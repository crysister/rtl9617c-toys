// SPDX-License-Identifier: GPL-2.0-or-later
'use strict';
'require form';
'require uci';

return form.Map.extend({
	render: function() {
		var m = new form.Map('luci', _('Client Stats'),
			_('Settings for the DHCP lease columns on the status overview.'));

		var s = m.section(form.NamedSection, 'main', 'core');
		s.anonymous = true;

		var o = s.option(form.Flag, 'hide_client_ipv6',
			_('Hide IPv6 addresses on the status overview'),
			_('When unchecked, the IPv6 address column is shown.'));
		o.default = o.disabled;

		return m.render();
	}
});
