include $(TOPDIR)/rules.mk

LUCI_TITLE:=RTL9617C per-client IPv6 / rate / traffic / connection columns for DHCP leases
LUCI_DESCRIPTION:=Optional LuCI Status Overview enhancement that appends \
  IPv6 address, upload rate, download rate, total traffic and active connections \
  columns to the DHCP lease table, adds a "devices without DHCP lease" table \
  below it, aligns the DHCPv6 lease table to the same columns, and provides a \
  small Client Stats settings page (hide IPv6 column). Rate/traffic data comes \
  from the hardware host-police counters (/sys/kernel/debug/rtl9617c_te/hostpol) \
  through an in-process ucode RPC, so it stays accurate while L3 hardware offload \
  is active; active connections come from the kernel conntrack table. Zero \
  feeds/luci patching; wraps view.status.include.40_dhcp at runtime.
LUCI_DEPENDS:=@TARGET_rtl9617c +luci-mod-status
LUCI_PKGARCH:=all
PKG_VERSION:=1.1.0
PKG_RELEASE:=1
PKG_LICENSE:=GPL-2.0-or-later

define Package/luci-app-rtl9617c-client-stats/postinst
#!/bin/sh
[ -n "$${IPKG_INSTROOT}" ] || {
	rm -f /tmp/luci-indexcache.*
	rm -rf /tmp/luci-modulecache/
	/etc/init.d/rpcd reload 2>/dev/null
}
exit 0
endef

define Package/luci-app-rtl9617c-client-stats/postrm
#!/bin/sh
[ -n "$${IPKG_INSTROOT}" ] || {
	rm -f /tmp/luci-indexcache.*
	rm -rf /tmp/luci-modulecache/
	/etc/init.d/rpcd reload 2>/dev/null
}
exit 0
endef

include $(TOPDIR)/feeds/luci/luci.mk
