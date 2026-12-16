include $(TOPDIR)/rules.mk

LUCI_TITLE:=RTL9617C SoC hardware stats (architecture / temperature / CPU%) for LuCI Status Overview
LUCI_DESCRIPTION:=Enriches the LuCI Status Overview "System" card with SoC \
  architecture, core count, frequency, temperature and CPU usage through an \
  in-process ucode RPC (luci.rtl9617c-hoststats.summary). Zero feeds/luci \
  patching: wraps view.status.include.10_system at runtime from a separate include.
LUCI_DEPENDS:=@TARGET_rtl9617c +luci-mod-status
LUCI_PKGARCH:=all
PKG_VERSION:=1.0.0
PKG_RELEASE:=1
PKG_LICENSE:=GPL-2.0-or-later

define Package/luci-app-rtl9617c-hoststats/postinst
#!/bin/sh
[ -n "$${IPKG_INSTROOT}" ] || {
	rm -f /tmp/luci-indexcache.*
	rm -rf /tmp/luci-modulecache/
	/etc/init.d/rpcd reload 2>/dev/null
}
exit 0
endef

define Package/luci-app-rtl9617c-hoststats/postrm
#!/bin/sh
[ -n "$${IPKG_INSTROOT}" ] || {
	rm -f /tmp/luci-indexcache.*
	rm -rf /tmp/luci-modulecache/
	/etc/init.d/rpcd reload 2>/dev/null
}
exit 0
endef

include $(TOPDIR)/feeds/luci/luci.mk
