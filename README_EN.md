<div align="center">

# 🧩 rtl9617c-toys

**Community Add-ons, LuCI Overview Enhancements & Lightweight Extensions for Realtek RTL9617C (Taurus)**

[简体中文](README.md) | **English**

[![License: GPL-2.0](https://img.shields.io/badge/License-GPL--2.0-blue.svg)](LICENSE)
[![OpenWrt & ImmortalWrt](https://img.shields.io/badge/OpenWrt%20%2F%20ImmortalWrt-Linux%206.18-orange.svg)](#quick-start)
[![Feed: Optional Toys](https://img.shields.io/badge/Feed-Optional%20Plugins-brightgreen.svg)](#design-rules--pr-guidelines)

*A decoupled, optional OpenWrt/ImmortalWrt feed for small, self-contained LuCI widgets and utilities—zero feed patches, zero file conflicts, hot-pluggable via `apk`/`opkg`.*

</div>

---

## 🧭 Role in the RTL9617C Ecosystem

| Repository | Scope | Maintenance Policy |
| :--- | :--- | :--- |
| [`rtl9617c-immortalwrt`](https://github.com/crysister/rtl9617c-immortalwrt) / [`rtl9617c-openwrt`](https://github.com/lyq1996/rtl9617c-openwrt) | Kernel drivers, DTS, base system fixes | Strictly minimal & clean |
| [`rtl9617c-packages`](https://github.com/crysister/rtl9617c-packages) | Core full-stack packages (PON, PE, QoS v2, IPTV v2, FXS, FTTR, WFO) | Heavy CI gate & high stability |
| **`rtl9617c-toys` (this repo)** | **Lightweight widgets, UI enhancements & community toys** (e.g. DHCP lease IPv6/rates/traffic, status widgets) | **Opt-in, low-friction PRs, zero upstream patches** |

---

## 📦 Included Toys

> PRs welcome! Use `luci-app-rtl9617c-status-temp` as the live reference template; see [docs/PLUGIN_GUIDE.md](docs/PLUGIN_GUIDE.md) for details.

| Package | Description | Compatibility | Status |
| :--- | :--- | :--- | :--- |
| [`luci-app-rtl9617c-status-temp`](luci-app-rtl9617c-status-temp) | **(Reference Toy)** Inserts an ImmortalWrt-aligned live SoC `Temperature` row on LuCI Status → Overview; auto-deduplicates when `autocore`/`tempinfo` already shows temperature, zero `feeds/luci` patches | OpenWrt & ImmortalWrt | Ready |
| [`luci-app-rtl9617c-client-stats`](luci-app-rtl9617c-client-stats) | Appends `IPv6 Address`, `Upload Rate`, `Download Rate`, `Total Traffic (Up / Down)` and `Active Connections` columns to the LuCI Status → Overview DHCP leases table, adds a devices-without-DHCP-lease table below it, aligns the DHCPv6 lease table, and provides a Client Stats settings page; reads hardware `hostpol` counters and conntrack through in-process ucode RPCs (rate stays accurate under L3 hardware offload; supports `mib all` batch latching and byte-based sorting), zero `feeds/luci` patches (by [@ratulation11233](https://github.com/ratulation11233)) | OpenWrt & ImmortalWrt | Ready |
| [`luci-app-rtl9617c-hoststats`](luci-app-rtl9617c-hoststats) | Enriches the Status → Overview system card with SoC architecture, core count, frequency, temperature and CPU usage via an in-process ucode RPC; wraps 10_system from a separate include, zero feeds/luci patches (by [@ratulation11233](https://github.com/ratulation11233)) | OpenWrt & ImmortalWrt | Ready |
| *(More community toys welcome—status widgets, quick utilities, etc.)* | — | OpenWrt & ImmortalWrt | Open for PRs |

---

## 🚀 Quick Start

Add this feed to your OpenWrt / ImmortalWrt `feeds.conf.default`:

```text
src-git rtl9617c_toys https://github.com/crysister/rtl9617c-toys.git;main
```

Update and index the feed:

```sh
./scripts/feeds update rtl9617c_toys
./scripts/feeds install -a -p rtl9617c_toys
```

Select desired packages under `LuCI → 3. Applications` in `make menuconfig` (all toys default to unselected and can also be installed/removed at runtime with `apk`/`opkg`).

---

## 🛠️ Design Rules & PR Guidelines

See [docs/PLUGIN_GUIDE.md](docs/PLUGIN_GUIDE.md) for templates. Every PR should follow 4 simple rules:

1. **One directory per toy, self-contained & opt-in**: Own `Makefile`, `@TARGET_rtl9617c` where hardware-specific, unselected by default, with `postinst`/`postrm` clearing LuCI caches and reloading `rpcd`.
2. **Zero file conflicts & zero `feeds/luci` patches**: Never overwrite or patch upstream files (`10_system.js`, `40_dhcp.js`, `luci-mod-status-index.json`, `/etc/config/{network,firewall,dhcp,omcproxy}` — enforced by CI). Wrap existing Status Overview includes via `L.require('view.status.include.<name>')` and add permissions via a standalone `/usr/share/rpcd/acl.d/*.json` drop-in.
3. **Low overhead & peaceful resource sharing**: Prefer in-process `rpcd` ucode plugins over forking shell CGI scripts. When reading `/sys/kernel/debug/rtl9617c_te/hostpol` (32-slot limit), prefer single-write `mib all`, compute rates from monotonic `rx`/`tx` deltas rather than `last_delta`, and respect `luci-app-rtl9617c-qos-v2` slot ownership.
4. **Clean lightweight CI**: Run `./scripts/run-ci-checks.sh` locally before opening a PR.

---

## 📄 License

Licensed under the **GNU General Public License v2.0 (GPL-2.0)** — see [LICENSE](LICENSE).
