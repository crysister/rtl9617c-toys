// SPDX-License-Identifier: GPL-2.0-or-later
'use strict';
'require baseclass';
'require rpc';
'require uci';
'require dom';
'require view.status.include.40_dhcp as dhcpInclude';

var callStats = rpc.declare({
	object: 'luci.rtl9617c-client-stats',
	method: 'stats',
	expect: { '': {} },
	reject: true
});

var callHostHints = rpc.declare({
	object: 'luci-rpc',
	method: 'getHostHints',
	expect: { '': {} }
});

var callConnCounts = rpc.declare({
	object: 'luci.rtl9617c-client-stats',
	method: 'conn_counts',
	expect: { '': {} }
});

var ALL_COLS = [
	{ key: 'v6',    label: _('IPv6 address') },
	{ key: 'up',    label: _('Upload rate') },
	{ key: 'down',  label: _('Download rate') },
	{ key: 'total', label: _('Total traffic (up / down)') }
];

var state = { stats: {}, hints: {}, counts: {}, leases: null, show_v6: true, colWidths: null, tableWidth: 0 };

/* 固定列宽（百分比，两表共用，和当前租约数据无关，避免刷新/重启后列宽随内容漂移导致溢出） */
var COL_WIDTH_PCT = {
	iface: '4.5%',
	hostname: '15%',
	ipv4: '7%',
	mac: '8.8%',
	v6: '15%',
	up: '7%',
	down: '7%',
	total: '9.5%',
	duid: '4.4%',
	iaid: '8%',
	conn: '6%',
	remaining: '6%',
	static: '5.8%'
};

function colWidthKey(label) {
	var t = String(label || '').replace(/\s+/g, ' ').trim().toLowerCase();
	if (/^(hostname|主机名)/.test(t)) return 'hostname';
	if (/^(interface|接口)/.test(t)) return 'iface';
	if (/^ipv4/.test(t)) return 'ipv4';
	if (/^mac/.test(t)) return 'mac';
	if (/^ipv6/.test(t)) return 'v6';
	if (/^(upload|上传)/.test(t)) return 'up';
	if (/^(download|下载)/.test(t)) return 'down';
	if (/^(total|总)/.test(t)) return 'total';
	if (/^duid/.test(t)) return 'duid';
	if (/^(iaid|身份)/.test(t)) return 'iaid';
	if (/^(active|活动)/.test(t)) return 'conn';
	if (/^(remaining|剩余)/.test(t)) return 'remaining';
	if (/^(static|静态)/.test(t)) return 'static';
	return null;
}

function applyColumnWidths(table) {
	if (!table || !table.querySelectorAll)
		return;
	var ths = table.querySelectorAll('tr.table-titles th');
	if (!ths.length)
		return;
	for (var i = 0; i < ths.length; i++) {
		var key = colWidthKey(textOf(ths[i]));
		if (key && COL_WIDTH_PCT[key]) {
			ths[i].style.width = COL_WIDTH_PCT[key];
			ths[i].style.minWidth = '0';
			ths[i].style.whiteSpace = 'normal';
			ths[i].style.overflowWrap = 'anywhere';
		}
	}
	table.style.tableLayout = 'fixed';
	table.style.width = '100%';
	table.style.wordBreak = 'break-word';
	table.style.overflowWrap = 'anywhere';
}

function cols() {
	return state.show_v6 ? ALL_COLS : ALL_COLS.filter(function(c) { return c.key != 'v6'; });
}

/* 把 IPv6 统一成 /proc/net/nf_conntrack 里的 4 位零填充小写写法 */
function norm6(ip) {
	var x = String(ip || '').replace(/\/\d+$/, '').toLowerCase();
	if (x.indexOf(':') < 0)
		return x;
	var parts = x.split('::');
	var left = parts[0] ? parts[0].split(':') : [];
	var right = (parts.length > 1 && parts[1]) ? parts[1].split(':') : [];
	var fill = 8 - left.length - right.length;
	var all = left.concat(new Array(fill > 0 ? fill : 0).fill('0'), right);
	return all.map(function(g) { return ('0000' + g).slice(-4); }).join(':');
}

/* 该设备所有已知 IPv4 + IPv6 地址的 conntrack 条目数之和 */
function deviceConnCount(mac, ipv4) {
	var c = state.counts || {};
	var n = 0;
	if (ipv4)
		n += Number(c[ipv4] || 0);
	var h = state.hints ? state.hints[(mac || '').toUpperCase()] : null;
	var arr = (h && Array.isArray(h.ip6addrs)) ? h.ip6addrs : [];
	arr.forEach(function(a) {
		if (a && a.indexOf(':') >= 0)
			n += Number(c[norm6(a)] || 0);
	});
	return n;
}

function connCell(mac, ipv4) {
	var n = deviceConnCount(mac, ipv4);
	var style = 'white-space:nowrap';
	if (n > 800)
		style += ';color:#e53935;font-weight:600';
	else if (n > 500)
		style += ';color:#f57c00;font-weight:600';
	return E('span', { 'data-value': String(n), 'style': style }, [ String(n) ]);
}

function deviceConnCountAll(mac) {
	var c = state.counts || {};
	var h = state.hints ? state.hints[(mac || '').toUpperCase()] : null;
	if (!h)
		return 0;
	var n = 0;
	(h.ipaddrs || []).forEach(function(a) { n += Number(c[a] || 0); });
	(h.ip6addrs || []).forEach(function(a) {
		if (a && a.indexOf(':') >= 0)
			n += Number(c[norm6(a)] || 0);
	});
	return n;
}

function connSpan(n) {
	var style = 'white-space:nowrap';
	if (n > 800)
		style += ';color:#e53935;font-weight:600';
	else if (n > 500)
		style += ';color:#f57c00;font-weight:600';
	return E('span', { 'data-value': String(n), 'style': style }, [ String(n) ]);
}

/* 没有 DHCP 租约的设备（静态 IP / ARP 邻居）单独一张小表 */
/* 把无租约设备设为静态租约（与 DHCPv4 租约表的「设为静态」一致） */
function reserveStatic(mac, name, ipaddr, ev) {
	if (ev && ev.currentTarget) {
		ev.currentTarget.classList.add('spinning');
		ev.currentTarget.disabled = true;
		ev.currentTarget.blur();
	}
	var cfg = uci.add('dhcp', 'host');
	if (name && name != '-')
		uci.set('dhcp', cfg, 'name', name);
	uci.set('dhcp', cfg, 'ip', ipaddr);
	uci.set('dhcp', cfg, 'mac', [ mac.toLowerCase() ]);
	return uci.save().then(L.bind(L.ui.changes.init, L.ui.changes))
		.then(L.bind(L.ui.changes.displayChanges, L.ui.changes));
}

function buildOtherTable() {
	var hints = state.hints || {};
	var leases = state.leases || {};
	var used = {};
	(leases.dhcp_leases || []).forEach(function(l) {
		if (l && l.macaddr) used[String(l.macaddr).toLowerCase()] = 1;
	});
	(leases.dhcp6_leases || []).forEach(function(l) {
		if (l && l.macaddr) used[String(l.macaddr).toLowerCase()] = 1;
	});
	var rows = [];
	for (var mac in hints) {
		var h = hints[mac];
		if (!h || !Array.isArray(h.ipaddrs) || !h.ipaddrs.length)
			continue;
		if (used[String(mac).toLowerCase()])
			continue;
		if (h.ipaddrs.indexOf('192.168.1.1') >= 0)
			continue;
		rows.push({ mac: mac, h: h, n: deviceConnCountAll(mac) });
	}
	if (!rows.length)
		return null;
	rows.sort(function(a, b) { return b.n - a.n; });

	var staticMacs = {};
	if (typeof uci !== 'undefined' && typeof uci.sections === 'function') {
		(uci.sections('dhcp', 'host') || []).forEach(function(host) {
			L.toArray(host.mac).forEach(function(m) {
				staticMacs[String(m).toLowerCase()] = 1;
			});
		});
	}

	var list = cols();
	var head = [
		E('th', { 'class': 'th' }, [ _('Hostname') ]),
		E('th', { 'class': 'th' }, [ _('IPv4 address') ]),
		E('th', { 'class': 'th' }, [ _('MAC address') ])
	];
	list.forEach(function(c) {
		head.push(E('th', { 'class': 'th', 'style': 'white-space:nowrap' }, [ c.label ]));
	});
	head.push(E('th', { 'class': 'th' }, [ _('DUID') ]));
	head.push(E('th', { 'class': 'th' }, [ _('IAID') ]));
	head.push(E('th', { 'class': 'th', 'style': 'white-space:nowrap' }, [ _('Active Connections') ]));
	head.push(E('th', { 'class': 'th' }, [ _('Remaining time') ]));
	head.push(E('th', { 'class': 'th cbi-section-actions' }, [ _('Static Lease') ]));

	var tbl = E('table', { 'id': 'rtl9617c_other_leases', 'class': 'table leases' }, [
		E('tr', { 'class': 'tr table-titles' }, head)
	]);
	applyColumnWidths(tbl);
	var data = rows.map(function(r) {
		var low = String(r.mac).toLowerCase();
		var cells = [
			r.h.name || '-',
			(r.h.ipaddrs || []).join(', ') || '-',
			r.mac
		];
		list.forEach(function(c) { cells.push(cellContent(c, low, (r.h.ipaddrs || [])[0] || '')); });
		cells.push('-');            /* DUID */
		cells.push('-');            /* IAID */
		cells.push(connSpan(r.n));  /* 活动连接 */
		cells.push('-');            /* 剩余时间 */
		if (typeof L.hasViewPermission === 'function' && !L.hasViewPermission())
			cells.push('-');
		else
			cells.push(E('button', {
				'class': 'cbi-button cbi-button-apply',
				'data-tooltip': _('Reserve a specific IP address for this device'),
				'disabled': staticMacs[low] ? true : undefined,
				'click': (function(mac, name, ipaddr) {
					return function(ev) { return reserveStatic(mac, name, ipaddr, ev); };
				})(low, r.h.name, (r.h.ipaddrs || [])[0] || '')
			}, [ _('Reserve IP') ]));
		return cells;
	});
	if (typeof cbi_update_table === 'function')
		cbi_update_table(tbl, data, '-');
	else {
		data.forEach(function(cells) {
			tbl.appendChild(E('tr', { 'class': 'tr' }, cells.map(function(c) {
				return E('td', { 'class': 'td' }, [ c ]);
			})));
		});
	}
	return E('div', { 'style': 'margin-top:1em' }, [
		E('h3', {}, [ '无 DHCP 租约的设备（静态 IP / ARP 邻居）' ]),
		tbl
	]);
}

/* 两张表统一使用同一套固定列宽（按表头文字匹配），不再从 v4 租约表测量后复制；
   这样 DHCP 租约表内容因重启/刷新变少时，下面这张表的 IPv6 列也不会被压窄。 */
function syncOtherWidths(tries) {
	if (tries == null)
		tries = 20;
	function attempt() {
		var t4 = document.getElementById('status_leases');
		var o = document.getElementById('rtl9617c_other_leases');
		if (!t4 || !o) {
			retry();
			return;
		}
		applyColumnWidths(t4);
		applyColumnWidths(o);
		if (!t4.querySelector('tr.table-titles th') || !o.querySelector('tr.table-titles th'))
			retry();
	}
	var remaining = tries;
	function retry() {
		if (remaining-- <= 0 || typeof setTimeout !== 'function')
			return;
		setTimeout(attempt, 100);
	}
	attempt();
}

function ensureHeader6(table) {
	var headRow = table.querySelector('tr.table-titles') || table.querySelector('tr');
	if (!headRow || headRow.querySelector('th[data-rtl9617c-v6="1"]'))
		return;
	var ths = Array.prototype.slice.call(headRow.querySelectorAll('th'));
	var hostIdx = -1, ip6Idx = -1, remIdx = -1;
	ths.forEach(function(th, i) {
		var t = textOf(th).trim();
		if (hostIdx < 0 && /^(主机名|Hostname)/i.test(t)) hostIdx = i;
		if (ip6Idx < 0 && /^(IPv6 地址|IPv6 addresses)/i.test(t)) ip6Idx = i;
		if (remIdx < 0 && /^(剩余时间|Remaining time)/i.test(t)) remIdx = i;
	});
	if (hostIdx < 0 || ip6Idx < 0 || remIdx < 0)
		return;
	function mkTh(label) {
		return E('th', { 'class': 'th', 'data-rtl9617c-v6': '1', 'data-sortable-row': 'true', 'style': 'white-space:nowrap' }, [ label ]);
	}
	var a1 = ths[hostIdx];
	[ _('IPv4 address'), _('MAC address') ].forEach(function(l) {
		var th = mkTh(l);
		a1.parentNode.insertBefore(th, a1.nextSibling);
		a1 = th;
	});
	var a2 = ths[ip6Idx];
	[ _('Upload rate'), _('Download rate'), _('Total traffic (up / down)') ].forEach(function(l) {
		var th = mkTh(l);
		a2.parentNode.insertBefore(th, a2.nextSibling);
		a2 = th;
	});
	ths[remIdx].parentNode.insertBefore(mkTh(_('Active Connections')), ths[remIdx]);
}

function ip6OwnerMap() {
	var m = {};
	for (var mac in (state.hints || {})) {
		var h = state.hints[mac];
		(h.ip6addrs || []).forEach(function(a) {
			if (a && a.indexOf(':') >= 0)
				m[norm6(a)] = mac;
		});
	}
	var l6 = (state.leases && state.leases.dhcp6_leases) || [];
	l6.forEach(function(l) {
		if (!l.macaddr)
			return;
		if (Array.isArray(l.ip6addrs))
			l.ip6addrs.forEach(function(a) { m[norm6(a)] = l.macaddr; });
		if (l.ip6addr)
			m[norm6(l.ip6addr)] = l.macaddr;
	});
	return m;
}

/* hostpol 没有条目的设备，用 RPC 从 conntrack 汇总的每 IP 速率/累计值补齐 */
function buildIpMap() {
	if (state.ipmap)
		return state.ipmap;
	var m = {};
	var ips = state.stats && state.stats.ips;
	if (ips) {
		for (var k in ips) {
			var key = k.indexOf(':') >= 0 ? norm6(k) : k;
			m[key] = ips[k];
		}
	}
	state.ipmap = m;
	return m;
}

function hostAddresses(mac, extraIp) {
	var out = [], seen = {};
	function add(ip) {
		if (!ip)
			return;
		ip = String(ip).trim();
		if (ip && !seen[ip]) {
			seen[ip] = 1;
			out.push(ip);
		}
	}
	if (extraIp) {
		String(extraIp).split(',').forEach(add);
	}
	var h = state.hints ? state.hints[String(mac).toUpperCase()] : null;
	if (h) {
		(h.ipaddrs || []).forEach(add);
		(h.ip6addrs || []).forEach(add);
	}
	var l = state.leases || {};
	(l.dhcp_leases || []).forEach(function(x) {
		if (x && String(x.macaddr || '').toLowerCase() == String(mac).toLowerCase())
			add(x.ipaddr);
	});
	(l.dhcp6_leases || []).forEach(function(x) {
		if (x && String(x.macaddr || '').toLowerCase() == String(mac).toLowerCase()) {
			(x.ip6addrs || []).forEach(add);
			if (x.ip6addr)
				add(x.ip6addr);
		}
	});
	return out;
}

function getHostStats(mac, extraIp) {
	if (!mac)
		return null;
	var stats = state.stats || {};
	var own = stats.hosts ? stats.hosts[mac] : null;
	if (own)
		return own;
	if (!stats.ips)
		return null;
	var ipm = buildIpMap();
	var rx = 0, tx = 0, rxr = 0, txr = 0, found = false;
	hostAddresses(mac, extraIp).forEach(function(ip) {
		var key = ip.indexOf(':') >= 0 ? norm6(ip) : ip;
		var e = ipm[key];
		if (!e)
			return;
		found = true;
		rx += Number(e.rx) || 0;
		tx += Number(e.tx) || 0;
		rxr += Number(e.rx_rate) || 0;
		txr += Number(e.tx_rate) || 0;
	});
	if (!found)
		return null;
	return { rx: rx, tx: tx, rx_rate: rxr, tx_rate: txr, fallback: true };
}

function statSpan(kind, mac) {
	var st = getHostStats(mac);
	if (kind === 'up')
		return E('span', { 'data-value': String(st ? st.rx_rate : 0) }, [ fmtRate(st ? st.rx_rate : 0) ]);
	if (kind === 'down')
		return E('span', { 'data-value': String(st ? st.tx_rate : 0) }, [ fmtRate(st ? st.tx_rate : 0) ]);
	return E('span', { 'data-value': String(st ? Number(st.rx) + Number(st.tx) : 0) },
		[ st ? (fmtBytes(st.rx) + ' / ' + fmtBytes(st.tx)) : '0 / 0' ]);
}

function wrapTable6(table) {
	if (!table || table.__rtl9617cBound6)
		return;
	var inst = (L && L.dom && typeof(L.dom.findClassInstance) === 'function')
		? L.dom.findClassInstance(table) : null;
	if (!inst || typeof(inst.update) !== 'function')
		return;
	var orig = inst.update;
	inst.update = function(data, placeholder) {
		ensureHeader6(table);
		var ths = table.querySelectorAll('tr.table-titles th');
		var iface = false;
		for (var i = 0; i < ths.length; i++) {
			if (/^(接口|Interface)$/i.test(textOf(ths[i]).trim()))
				iface = true;
		}
		var want = ths.length;
		if (Array.isArray(data)) {
			var owners = ip6OwnerMap();
			data = data.map(function(row) {
				if (!Array.isArray(row) || row.length >= want)
					return row;
				var off = iface ? 1 : 0;
				var ip6txt = textOf(row[off + 1]);
				var mac = null;
				var toks = ip6txt.match(/[0-9a-fA-F:]{6,}/g) || [];
				for (var k = 0; k < toks.length && !mac; k++)
					mac = owners[norm6(toks[k])] || null;
				var hint = (mac && state.hints) ? state.hints[mac.toUpperCase()] : null;
				var ipv4txt = (hint && Array.isArray(hint.ipaddrs) && hint.ipaddrs.length) ? hint.ipaddrs.join(', ') : '-';
				var cells = [
					row[off + 0],
					E('span', { 'style': 'white-space:nowrap' }, [ ipv4txt ]),
					E('span', { 'style': 'white-space:nowrap' }, [ mac || '-' ]),
					row[off + 1],
					statSpan('up', mac),
					statSpan('down', mac),
					statSpan('total', mac),
					row[off + 2],
					row[off + 3],
					connSpan(mac ? deviceConnCountAll(mac) : 0),
					row[off + 4]
				];
				var prefix = iface ? [ row[0] ] : [];
				var rest = row.slice(off + 5);
				return prefix.concat(cells, rest);
			});
		}
		return orig.call(this, data, placeholder);
	};
	table.__rtl9617cBound6 = true;
}

function fmtBytes(b) {
	if (b == null)
		return '-';
	var u = [ 'B', 'KB', 'MB', 'GB', 'TB' ], i = 0, v = Number(b);
	while (v >= 1024 && i < u.length - 1) {
		v /= 1024;
		i++;
	}
	return (i ? v.toFixed(1) : v) + ' ' + u[i];
}

function fmtRate(v) {
	var n = Number(v || 0);
	if (n <= 0)
		return '0 B/s';
	if (n < 1024)
		return Math.round(n) + ' B/s';
	if (n < 1048576)
		return (n / 1024).toFixed(1) + ' KB/s';
	if (n < 1073741824)
		return (n / 1048576).toFixed(1) + ' MB/s';
	return (n / 1073741824).toFixed(2) + ' GB/s';
}

function textOf(v) {
	if (v == null)
		return '';
	if (typeof(v) === 'string' || typeof(v) === 'number')
		return String(v);
	if (v.textContent != null)
		return String(v.textContent);
	return '';
}

function macOf(v) {
	var m = textOf(v).match(/([0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}/);
	return m ? m[0].toLowerCase() : null;
}

/* 每类只保留一个：每个公网 /64 前缀 1 个、ULA 1 个、链路本地 1 个 */
function v6Addrs(mac) {
	var h = state.hints ? state.hints[mac.toUpperCase()] : null;
	var arr = (h && Array.isArray(h.ip6addrs) ? h.ip6addrs : []).map(function(a) {
		return a.replace(/\/128$/, '');
	});

	var seen = {}, keep = [];
	arr.forEach(function(a) {
		var low = a.toLowerCase(), key;
		if (low.indexOf('fe80') === 0)
			key = 'll';
		else if (low.indexOf('fd') === 0 || low.indexOf('fc') === 0)
			key = 'ula';
		else
			key = low.split(':').slice(0, 4).join(':');
		if (!seen[key]) {
			seen[key] = 1;
			keep.push(a);
		}
	});
	return keep;
}

/* 单元格内容：DOM 节点（IPv6 多行）或字符串 */
function cellContent(col, mac, extraIp) {
	var st = getHostStats(mac, extraIp);

	switch (col.key) {
	case 'v6':
		var addrs = v6Addrs(mac);
		if (!addrs.length)
			return '-';
		return E('div', {}, addrs.map(function(a) {
			return E('div', { 'style': 'line-height:1.4;word-break:break-all;overflow-wrap:anywhere' }, [ a ]);
		}));
	case 'up':
		return E('span', { 'data-value': String(st ? st.rx_rate : 0) },
			[ fmtRate(st ? st.rx_rate : 0) ]);
	case 'down':
		return E('span', { 'data-value': String(st ? st.tx_rate : 0) },
			[ fmtRate(st ? st.tx_rate : 0) ]);
	case 'total':
		var total = st ? (Number(st.rx) + Number(st.tx)) : 0;
		return E('span', { 'data-value': String(total) },
			[ fmtBytes(st ? st.rx : 0) + ' / ' + fmtBytes(st ? st.tx : 0) ]);
	}
	return '-';
}

/* 在表头 MAC 列后插入我们的列（带 data-sortable-row，可排序） */
/* 表头被我们加列后，同步 UITable 的列类/排序配置，避免 td 类错位（如总流量被当成操作列右对齐） */
function syncTableOptions(table, headRow) {
	var inst = (L && L.dom && typeof(L.dom.findClassInstance) === 'function')
		? L.dom.findClassInstance(table) : null;
	if (!inst || !inst.options)
		return;
	var ths = headRow.querySelectorAll('th');
	var cls = [], srt = [];
	for (var i = 0; i < ths.length; i++) {
		cls.push(Array.prototype.slice.call(ths[i].classList).filter(function(x) { return x != 'th'; }));
		srt.push(!ths[i].classList.contains('cbi-section-actions'));
	}
	inst.options.captionClasses = cls;
	inst.options.sortable = srt;
}

function ensureHeader(table) {
	var headRow = table.querySelector('tr.table-titles') || table.querySelector('tr');
	if (!headRow)
		return -1;

	var list = cols();
	var injected = headRow.querySelectorAll('th[data-rtl9617c="1"]');

	if (injected.length != list.length) {
		for (var d = injected.length - 1; d >= 0; d--)
			if (injected[d].parentNode)
				injected[d].parentNode.removeChild(injected[d]);
	}

	var ths = headRow.querySelectorAll('th');
	var macIdx = -1;
	for (var i = 0; i < ths.length; i++) {
		if (/^MAC/i.test(textOf(ths[i]).trim())) {
			macIdx = i;
			break;
		}
	}
	if (macIdx < 0)
		return -1;

	if (!headRow.querySelector('th[data-rtl9617c="1"]')) {
		var anchor = ths[macIdx];
		for (var c = list.length - 1; c >= 0; c--) {
			var th = E('th', {
				'class': 'th',
				'data-rtl9617c': '1',
				'data-sortable-row': 'true',
				'style': 'white-space:nowrap'
			}, [ list[c].label ]);
			anchor.parentNode.insertBefore(th, anchor.nextSibling);
		}
	}
	/* 在「剩余时间 / Remaining time」列前插入「活动连接」列 */
	var connTh = headRow.querySelector('th[data-rtl9617c-conn="1"]');
	if (!connTh) {
		var ths2 = headRow.querySelectorAll('th');
		var rIdx = -1;
		for (var r = 0; r < ths2.length; r++) {
			var htxt = textOf(ths2[r]).trim();
			if (/^(剩余时间|Remaining time)/i.test(htxt)) { rIdx = r; break; }
		}
		if (rIdx > 0) {
			connTh = E('th', {
				'class': 'th',
				'data-rtl9617c-conn': '1',
				'data-sortable-row': 'true',
				'style': 'white-space:nowrap'
			}, [ _('Active Connections') ]);
			ths2[rIdx].parentNode.insertBefore(connTh, ths2[rIdx]);
		}
	}
	applyColumnWidths(table);
	syncTableOptions(table, headRow);
	return macIdx;
}

function wrapTable(table) {
	if (!table || table.__rtl9617cBound)
		return;

	var inst = (L && L.dom && typeof(L.dom.findClassInstance) === 'function')
		? L.dom.findClassInstance(table) : null;
	if (!inst || typeof(inst.update) !== 'function')
		return;

	var orig = inst.update;

	inst.update = function(data, placeholder) {
		var macIdx = ensureHeader(table);
		var list = cols();

		if (Array.isArray(data) && macIdx >= 0) {
			var want = table.querySelectorAll('tr.table-titles th').length;
			var ths = table.querySelectorAll('tr.table-titles th');
			var ipIdx = -1, connIdx = -1;
			for (var t = 0; t < ths.length; t++) {
				if (ipIdx < 0 && /^(IPv4 地址|IPv4 address)/i.test(textOf(ths[t]).trim()))
					ipIdx = t;
				if (connIdx < 0 && ths[t].getAttribute && ths[t].getAttribute('data-rtl9617c-conn') === '1')
					connIdx = t;
			}
			data = data.map(function(row) {
				if (!Array.isArray(row) || row.length >= want)
					return row;
				var mac = macOf(row[macIdx]);
				var ipv4 = ipIdx >= 0 ? textOf(row[ipIdx]).trim() : '';
				var out = row.slice();
				for (var k = 0; k < list.length; k++)
					out.splice(macIdx + 1 + k, 0, cellContent(list[k], mac, ipv4));
				if (connIdx >= 0)
					out.splice(connIdx, 0, connCell(mac, ipv4));
				return out;
			});
		}

		return orig.call(this, data, placeholder);
	};

	table.__rtl9617cBound = true;
}

/* 租约主机名为空（DHCP 租约里是 *）时，用静态租约名或主机线索名兜底 */
function fillLeaseHostnames(table) {
	if (!table || typeof(table.querySelector) !== 'function')
		return;
	var header = table.querySelector('tr');
	if (!header)
		return;
	var ths = header.querySelectorAll('th');
	var hostIdx = -1, macIdx = -1;
	for (var i = 0; i < ths.length; i++) {
		var t = String(ths[i].textContent || '').trim();
		if (/^(hostname|主机名)/i.test(t))
			hostIdx = i;
		if (/^mac(\s|$|地址)/i.test(t))
			macIdx = i;
	}
	if (hostIdx < 0 || macIdx < 0)
		return;

	var staticNames = {};
	try {
		(uci.sections('dhcp', 'host') || []).forEach(function(host) {
			L.toArray(host.mac).forEach(function(m) {
				var mac = String(m).toLowerCase();
				if (host.name)
					staticNames[mac] = host.name;
			});
		});
	} catch (e) {}

	var rows = table.querySelectorAll('tr');
	for (var r = 1; r < rows.length; r++) {
		var cells = rows[r].querySelectorAll('td');
		if (cells.length <= Math.max(hostIdx, macIdx))
			continue;
		var hostCell = cells[hostIdx];
		var cur = String(hostCell.textContent || '').trim();
		if (cur !== '-' && cur !== '')
			continue;
		var mm = String(cells[macIdx].textContent || '').match(/([0-9a-fA-F]{2}(?::[0-9a-fA-F]{2}){5})/);
		if (!mm)
			continue;
		var mac = mm[1].toLowerCase();
		var name = staticNames[mac];
		if (!name) {
			var h = state.hints ? state.hints[mac.toUpperCase()] : null;
			if (h && h.name)
				name = h.name;
		}
		if (name)
			hostCell.textContent = name;
	}
}

if (dhcpInclude && !dhcpInclude.__rtl9617cStatsPatched &&
    typeof(dhcpInclude.load) === 'function' &&
    typeof(dhcpInclude.render) === 'function') {
	var origLoad = dhcpInclude.load;
	var origRender = dhcpInclude.render;

	dhcpInclude.__rtl9617cStatsPatched = true;

	dhcpInclude.load = function() {
		return Promise.all([
			origLoad.call(this),
			callStats().catch(function() { return {}; }),
			callHostHints().catch(function() { return {}; }),
			uci.load('luci').then(function() {
				return uci.get('luci', 'main', 'hide_client_ipv6');
			}).catch(function() { return null; })
		]).then(function(res) {
			/* 配置缺失 = 显示；只有显式勾选「隐藏」时值为 '1' */
			state.show_v6 = (res[3] != '1');
			var st = res[1] || {};
			state.counts = st.counts || {};
			state.leases = (res[0] && res[0][0]) || null;
			return { __rtl9617cStats: true, orig: res[0], stats: st, hints: res[2], counts: state.counts };
		});
	};

	dhcpInclude.render = function(data) {
		var wrapped = (data && data.__rtl9617cStats === true);
		var origData = wrapped ? data.orig : data;
		var stats = wrapped ? data.stats : null;
		var hints = wrapped ? data.hints : null;
		var counts = wrapped ? data.counts : null;
		var node = origRender.call(this, origData);

		if (stats) {
			state.stats = stats;
			state.ipmap = null;
		}
		if (hints)
			state.hints = hints;
		if (counts)
			state.counts = counts;

		if (node && typeof(node.querySelector) === 'function') {
			var table = node.querySelector('#status_leases') || node;
			if (table && table.querySelector) {
				ensureHeader(table);
				wrapTable(table);
				var inst = (L && L.dom && typeof(L.dom.findClassInstance) === 'function')
					? L.dom.findClassInstance(table) : null;
				if (inst && inst.data)
					inst.update(inst.data);
				fillLeaseHostnames(table);
			}
		}
		if (node && typeof(node.querySelector) === 'function') {
			var table6 = node.querySelector('#status_leases6');
			if (table6 && table6.querySelector) {
				ensureHeader6(table6);
				wrapTable6(table6);
				var inst6 = (L && L.dom && typeof(L.dom.findClassInstance) === 'function')
					? L.dom.findClassInstance(table6) : null;
				if (inst6 && inst6.data)
					inst6.update(inst6.data);
			}
			var other = buildOtherTable();
			var t4 = node.querySelector('#status_leases');
			if (other) {
				if (t4 && t4.parentNode)
					t4.parentNode.insertBefore(other, t4.nextSibling);
				else if (node.appendChild)
					node.appendChild(other);
			}
			if (other)
				syncOtherWidths(20);
		}
		return node;
	};
}

return baseclass.extend({
	title: '',
	render: function() {
		return null;
	}
});
