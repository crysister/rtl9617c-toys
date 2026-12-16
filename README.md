<div align="center">

# 🧩 rtl9617c-toys

**Realtek RTL9617C (Taurus) 开源社区小挂件、LuCI 概览增强与轻量扩展插件源（独立可选 Feed）**

**简体中文** | [English](README_EN.md)

[![License: GPL-2.0](https://img.shields.io/badge/License-GPL--2.0-blue.svg)](LICENSE)
[![OpenWrt & ImmortalWrt](https://img.shields.io/badge/OpenWrt%20%2F%20ImmortalWrt-Linux%206.18-orange.svg)](#快速接入)
[![Feed: Optional Toys](https://img.shields.io/badge/Feed-Optional%20Plugins-brightgreen.svg)](#设计原则与-pr-规范)

*把各种有趣、实用、轻量的 LuCI 小挂件与扩展工具独立聚合在这里，与核心仓库彻底解耦，按需选装、热装热卸、零侵入主树。*

</div>

---

## 🧭 在 RTL9617C 生态中的定位

| 仓库 | 定位 | 维护策略 |
| :--- | :--- | :--- |
| [`rtl9617c-immortalwrt`](https://github.com/crysister/rtl9617c-immortalwrt) / [`rtl9617c-openwrt`](https://github.com/lyq1996/rtl9617c-openwrt) | 内核驱动、DTS、基础系统修复 | 严格克制、保持主树洁净 |
| [`rtl9617c-packages`](https://github.com/crysister/rtl9617c-packages) | 核心全栈功能套件（PON / PE / QoS v2 / IPTV v2 / FXS / FTTR / WFO） | 强 CI 门禁、核心稳定 |
| **`rtl9617c-toys`（本仓库）** | **轻量挂件、UI 增强与社区小工具**（如 DHCP 租约速率/IPv6、状态小卡片、便捷工具等） | **按需选装、低门槛收 PR、零上游补丁** |

---

## 📦 收录挂件一览

> 欢迎提交 PR 贡献你的 RTL9617C 小挂件！`luci-app-rtl9617c-status-temp` 为本仓库的标准示范挂件，更多规范见 [插件编写指南](docs/PLUGIN_GUIDE.md)。

| 软件包名 | 功能简介 | 兼容性 | 状态 |
| :--- | :--- | :--- | :--- |
| [`luci-app-rtl9617c-status-temp`](luci-app-rtl9617c-status-temp) | **（标准示范挂件）** 在 LuCI「状态 → 总览」插入与 ImmortalWrt 主线对齐的 SoC 实时「温度」行；若 `autocore` / `tempinfo` 已显示温度则自动去重，零 `feeds/luci` 补丁 | OpenWrt & ImmortalWrt | 可用 |
| [`luci-app-rtl9617c-client-stats`](luci-app-rtl9617c-client-stats) | 在 LuCI「状态 → 总览」DHCP 租约表追加「IPv6 地址 / 上传速度 / 下载速度 / 总流量（上 / 下）/ 活动连接」列，并在下方增加「无 DHCP 租约的设备」小表、对齐 DHCPv6 租约表列、提供 Client Stats 设置页；通过进程内 ucode RPC 读取硬件 hostpol 计数器与 conntrack（L3 硬件流卸载下速率依然准确，支持 mib all 批量锁存、按字节排序），零 feeds/luci 补丁（by [@ratulation11233](https://github.com/ratulation11233)） | OpenWrt & ImmortalWrt | 可用 |
| [`luci-app-rtl9617c-hoststats`](luci-app-rtl9617c-hoststats) | 在「状态 → 总览」的系统卡片中补充 SoC 架构 / 核心数 / 频率 / 温度 / CPU 使用率（进程内 ucode RPC）；以独立 include 包装 10_system，零 feeds/luci 补丁（by [@ratulation11233](https://github.com/ratulation11233)） | OpenWrt & ImmortalWrt | 可用 |
| *(更多小挂件征集中，如状态小卡片、网络 / 系统便捷工具等)* | — | OpenWrt & ImmortalWrt | 欢迎 PR |

---

## 🚀 快速接入

在你的 OpenWrt / ImmortalWrt 源码根目录的 `feeds.conf.default` 中追加一行：

```text
src-git rtl9617c_toys https://github.com/crysister/rtl9617c-toys.git;main
```

更新并安装 Feed 索引：

```sh
./scripts/feeds update rtl9617c_toys
./scripts/feeds install -a -p rtl9617c_toys
```

随后在 `make menuconfig` 的 `LuCI → 3. Applications`（或对应分类）中按需勾选即可；所有挂件均默认不选中，也支持编出 `.apk` / `.ipk` 后在运行期热装热卸。

---

## 🛠️ 设计原则与 PR 规范（4 条铁律）

为了让小挂件在 OpenWrt 与 ImmortalWrt 双平台长期免维护、且不互相踩踏，提交 PR 请遵循以下 4 条规范（详见 [docs/PLUGIN_GUIDE.md](docs/PLUGIN_GUIDE.md)）：

1. **一挂件一目录、独立可插拔**：
   - 每个挂件放在独立一级目录下、自带完整 `Makefile`，RTL9617C 专用包声明 `@TARGET_rtl9617c`，默认不勾选；
   - 提供 `postinst` / `postrm` 清理 `/tmp/luci-modulecache/`、`/tmp/luci-indexcache.*` 并重载 `rpcd`，确保运行期 `apk` / `opkg` 装卸即刻生效与还原。
2. **零文件冲突、零 `feeds/luci` 补丁**：
   - **禁止**覆盖或 patch 上游文件（如 `10_system.js`、`40_dhcp.js`、`luci-mod-status-index.json`、`/etc/config/{network,firewall,dhcp,omcproxy}` — CI 会自动拦截）；
   - 如需扩展「状态 → 总览」已有区块，请放独立的 `view/status/include/*.js` 并用 `L.require('view.status.include.<target>')` 做运行期单例装饰；权限通过独立的 `/usr/share/rpcd/acl.d/*.json` 增量合并。
3. **不抢占核心模块独占资源、避免轮询高开销**：
   - 后台采集优先用进程内 **`rpcd` ucode 插件**（`/usr/share/rpcd/ucode/luci.*`），避免每次轮询 fork 大量 shell 进程；
   - 使用 `/sys/kernel/debug/rtl9617c_te/hostpol`（32 槽位上限）时，优先用单次 `mib all` 采样并基于单调累加值 `rx`/`tx` 算差分速率，注意与 `luci-app-rtl9617c-qos-v2` 和平共存及满槽优雅降级。
4. **通过轻量 CI 检查**：
   - 本地可先运行 `./scripts/run-ci-checks.sh` 验证 shell / JS / ucode / JSON / PO 语法、零冲突门禁及无编译产物残留。

---

## 📄 开源协议

本仓库默认采用 **GNU General Public License v2.0 (GPL-2.0)** 开源协议，详见 [LICENSE](LICENSE)。
