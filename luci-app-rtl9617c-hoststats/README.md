# luci-app-rtl9617c-hoststats

可选 LuCI 概览增强：丰富「状态 → 总览」的系统卡片（`10_system.js`）：

- **Architecture** 行改为 `SoC part × 核心数 (频率 MHz, 温度 °C)`（如 `Cortex-A55 × 4 (1000MHz, 54.0°C)`）
- **CPU usage (%)** 行优先使用 `/proc/stat` 差分的真实使用率（不再依赖 `luci.getCPUUsage` 的延迟值）

数据来自进程内 ucode RPC `luci.rtl9617c-hoststats.summary`（`/proc/cpuinfo`、`/proc/stat`、
`/sys/class/thermal`、`/sys/devices/system/cpu/cpu0/cpufreq`、`/sys/devices/soc0/machine`），
不需要外部进程、不依赖 `autocore`。

## 实现

| 项目 | 做法 |
|---|---|
| 前端 | 独立文件 `view/status/include/12_rtl9617c_hoststats.js`，运行期包装 `10_system` 单例（与 `status-temp` 同款单例装饰），**不修改/不覆盖 `10_system.js`** |
| RPC | `luci.rtl9617c-hoststats.summary`（ucode 进程内插件），首次返回后缓存 CPU 计数器用于差分 |
| 去重 | 只修改已有的 `Architecture` / `CPU usage (%)` 行，不新增重复行；与 `luci-app-rtl9617c-status-temp`（温度行）可同时安装 |
| 依赖 | `@TARGET_rtl9617c +luci-mod-status`，纯 JS + ucode，所有平台可用 |

## 返回字段

```json
{
  "arch": "RTL9617C",
  "cores": 4,
  "part": "Cortex-A55",
  "model": "ARMv8 Processor rev 0 (v8l)",
  "temp_c": 54,
  "freq_mhz": 1000,
  "governor": "userspace",
  "cpu_pct": 27
}
```

`cpu_pct` 首次调用为 `null`（需要两次采样），前端自动回退到原系统卡片的 CPU 使用率。

## 实测（PT1500-H10，kernel 6.18.64）

- `summary` 单次约 1~2 ms
- 概览页每 5 秒轮询一次，整机 CPU 开销可忽略
- 温度 54°C、频率 1000MHz、4 核 Cortex-A55 显示正常

## 安装

```sh
apk add --allow-untrusted luci-app-rtl9617c-hoststats-*.apk
# 或
opkg install luci-app-rtl9617c-hoststats_*.ipk
```

安装后强制刷新浏览器（`Ctrl+Shift+R`）。

## 卸载

```sh
apk del luci-app-rtl9617c-hoststats
```

## License

GPL-2.0-or-later
