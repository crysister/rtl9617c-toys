// SPDX-License-Identifier: GPL-2.0-or-later
'use strict';
'require baseclass';
'require rpc';
'require view.status.include.10_system as systemInclude';

var callHwStat = rpc.declare({
	object: 'luci.rtl9617c-hoststats',
	method: 'summary',
	expect: { '': {} }
});

if (systemInclude && !systemInclude.__rtl9617cHostStatsPatched &&
	typeof(systemInclude.load) === 'function' &&
	typeof(systemInclude.render) === 'function') {
	var origLoad = systemInclude.load;
	var origRender = systemInclude.render;

	systemInclude.__rtl9617cHostStatsPatched = true;

	systemInclude.load = function() {
		return Promise.all([
			origLoad.call(this),
			callHwStat().catch(function() { return null; })
		]).then(function(results) {
			return { __rtl9617cHostStats: true, orig: results[0], hwstat: results[1] };
		});
	};

	systemInclude.render = function(data) {
		var wrapped = (data && data.__rtl9617cHostStats === true);
		var origData = wrapped ? data.orig : data;
		var hwstat = wrapped ? data.hwstat : null;
		var table = origRender.call(this, origData);

		if (hwstat && table && typeof(table.querySelectorAll) === 'function') {
			var rows = table.querySelectorAll('tr, .tr');
			var archLabel = _('Architecture');
			var cpuLabel = _('CPU usage (%)');

			for (var i = 0; i < rows.length; i++) {
				var cells = rows[i].querySelectorAll('td, .td');
				if (cells.length < 2)
					continue;

				var key = (cells[0].textContent || '').trim();
				if (key === archLabel) {
					var pre = (hwstat.arch === 'aarch64' || hwstat.arch === 'arm64') ? 'ARMv8 ' : '';
					var base = hwstat.part || (cells[1].textContent || '').trim();
					cells[1].textContent = '%s%s × %d (%dMHz, %.1f°C)'.format(
						pre, base, hwstat.cores || 0, hwstat.freq_mhz || 0, hwstat.temp_c || 0);
				}
				else if (key === cpuLabel && hwstat.cpu_pct != null) {
					cells[1].textContent = hwstat.cpu_pct + '%';
				}
			}
		}

		return table;
	};
}

return baseclass.extend({
	title: '',
	render: function() {
		return null;
	}
});
