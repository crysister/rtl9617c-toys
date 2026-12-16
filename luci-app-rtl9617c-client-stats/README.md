# luci-app-rtl9617c-client-stats

可选 LuCI 概览增强：在「状态 → 概览 → DHCP 租约」区域增加：

- DHCPv4 租约表追加 **IPv6 地址 / 上传速度 / 下载速度 / 总流量（上 / 下） / 活动连接** 列
- 在 v4 租约表下方新增「**无 DHCP 租约的设备（静态 IP / ARP 邻居）**」表
  （主机名 / IPv4 / MAC / IPv6 / 上传 / 下载 / 总流量 / DUID / IAID / 活动连接 / 剩余时间 / 静态租约；
  无租约设备本来没有的字段显示 `-`；列宽与 v4 租约表对齐；支持排序；最后一列有「设为静态」按钮）
- DHCPv6 租约表补齐与 v4 相同的列（12 列）

速率 / 总流量来自 **硬件 hostpolice 计数器**（`/sys/kernel/debug/rtl9617c_te/hostpol`），
因此在 **L3 硬件流卸载开启时依然准确** —— 这是本挂件的核心价值：
conntrack / nlbwmon 这类软件记账在 offload 之后看不到流量，而 hostpol 是芯片自己数的。

活动连接来自 **conntrack 表**（`/proc/net/nf_conntrack`），按设备 IPv4 + IPv6 地址聚合。

## 设计要点

| 项目 | 做法 |
|---|---|
| 数据通道 | rpcd **ucode 进程内 RPC**（`luci.rtl9617c-client-stats`：`stats` / `conn_counts` / `reset`），不 fork 外部进程 |
| 锁存 | 优先单次写 `mib all`（需 `rtl9617c-immortalwrt@2f75670452` 及以上），失败自动回退逐条 `mib <idx>` |
| 速率 | 用累计 `rx`/`tx` 差分除以采样间隔，**不依赖会被其他轮询方清零的 `last_delta`** |
| 活动连接 | `conn_counts` 读 `/proc/net/nf_conntrack`，按原始方向的源 / 目的 IP 各计 1，2.5 秒缓存；前端按设备 MAC 的 IPv4+IPv6 地址汇总 |
| 前端 | 独立文件 `view/status/include/41_*.js`，运行期包装 `40_dhcp` 单例，**不修改 feeds/luci 任何文件** |
| 排序 | 新列通过表格实例的数据数组插入，走 LuCI `UITable` 的同一套排序；无租约小表也用 `cbi_update_table` 生成 |
| 列宽对齐 | 小表 `table-layout: fixed`，表头列宽从 v4 租约表实测后写入（并缓存到下一次渲染，避免闪动） |
| v4 表兼容 | 给 v4 表补列后同步 `UITable.options` 的 `captionClasses` / `sortable`，避免原操作列类名错配到新列 |
| 无租约设备 | 从 host hints（ARP / neighbor + DHCP）取不在租约表、且不是路由器自身的设备；「设为静态」执行 `uci add dhcp host` |
| 缓存 | 2.5 秒，与概览页 5 秒轮询配合，避免重复锁存 |

## 实测开销（PT1500-H10，22 台设备）

| 指标 | 数值 |
|---|---|
| 单次 `stats` | 6~8 ms（`mib all` 批量锁存） |
| 单次 `conn_counts` | 约 2~5 ms（按当前 conntrack 条目数） |
| 概览页轮询总开销 | 约 10 ms / 5 秒 |
| 整机 CPU | 4~5%（与不加挂件持平） |
| 速率准确度 | 与真实下载量对比误差 <1% |

## 活动连接列口径

- 统计的是 **conntrack 条目数**（当前存活连接），不是新建连接速率；
- 每条连接对一台设备只计 1 次：设备 IP 作为原始方向的源或目的都计入（所以入站、端口映射的连接也会算）；
- 聚合该设备全部已知 IPv4 + IPv6 地址（租约地址 + host hints 里的地址）；
- 全部协议、全部状态（TCP/UDP/ICMP，`SYN_SENT` / `UNREPLIED` 半开也算）；
- 与状态页「活动连接」（`nf_conntrack_count`）**不是同一个数**：后者是整张 conntrack 表条目数（还包含路由器自身连接、对端地址等），各设备列之和一般小于它，这是正常的；
- 阈值着色：**> 500 橙色、> 800 红色**，便于快速发现 P2P 客户端。

## 行为说明

- `rx` = **上行**（主机 → 路由器），`tx` = **下行**（路由器 → 主机）
- 速率单位显示为 `B/s`、`KB/s`、`MB/s`、`GB/s`（**字节**，与网盘/浏览器口径一致）
- 总流量列显示 `上行 / 下行` 累计字节
- 每台设备最多显示 3 个 IPv6 地址：每个公网 /64 前缀一个、ULA 一个、链路本地一个
- 设备在 hostpol 中没有条目时（例如已被 QoS 移除），速率列显示 `0 B/s`，IPv6 列仍正常
- 活动连接列按数字排序（`data-value`）；无租约小表点击表头可排序（经 session 保持 5 秒刷新后的排序状态）

## 安装

```sh
apk add --allow-untrusted luci-app-rtl9617c-client-stats-*.apk
# 或
opkg install luci-app-rtl9617c-client-stats_*.ipk
```

安装后强制刷新浏览器（`Ctrl+Shift+R`）。

## 卸载

```sh
apk del luci-app-rtl9617c-client-stats
```

`postrm` 会清理 LuCI 缓存并重载 rpcd，无需额外操作。

## 已知限制

- **排序箭头**：LuCI 的排序小三角样式只定义在 `bootstrap/cascade.css`，Argon 主题未包含该样式，
  因此 Argon 下点击表头能正常排序但没有箭头指示（bootstrap 主题下正常显示）
- 新列按字节数排序（`data-value`），不是按显示文本排序
- 需要内核提供 `hostpol` debugfs；无该节点的机型上速率列降级为 `0 B/s` / `-`
- 32 个 hostpol 槽位由 `luci-app-rtl9617c-qos-v2` 与本挂件共享，设备数超过 32 台时后接入的设备不会有速率数据
- 活动连接列依赖内核 conntrack（`/proc/net/nf_conntrack`），并依赖 host hints 提供设备的 IPv4/IPv6 地址集合；
  设备临时 IPv6 地址未出现在 host hints 里时，这部分连接会漏计
- 「无 DHCP 租约的设备」小表依赖 ARP / host hints：完全离线、且没有有效 DHCP 租约的设备不会出现
- 设为静态租约走 LuCI 的 `uci.save() + changes.displayChanges()`（和 v4 租约表按钮一致，需要在提示条里再点“保存并应用”）

## IPv6 列开关

「系统 → 系统 → 语言和界面」里的开关名为 **「在状态页隐藏 IPv6 地址」**（`luci.main.hide_client_ipv6`）。

采用「隐藏」而不是「显示」语义的原因：LuCI 的 `form.Flag` 在**取消勾选**时会把选项当作空值
从配置里删除（`rmempty` 行为），若用「显示」语义，取消勾选后配置项消失、读不到值，
就无法与「从未设置过」区分。反过来用「隐藏」语义即可：

| 操作 | 配置状态 | 效果 |
|---|---|---|
| 从未设置 | 选项不存在 | 显示 IPv6（默认） |
| 勾选「隐藏」 | `hide_client_ipv6='1'` | 隐藏 |
| 取消「隐藏」 | 选项被删除 | 显示 |

> 注意：`system.js` 里的这个开关属于**用户侧可选定制**，本包只负责读取该配置项；
> 未做此改动的系统上，挂件默认显示 IPv6 列。

## License

GPL-2.0-or-later
