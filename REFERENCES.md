# GitHub 相關專案

查詢日期：2027-01-01，星數與授權以當天為準。bbPOV-P 和 POV_Wheel_Display 讀過部分韌體，其他主要看說明文件和檔案清單，都沒有實際執行過。

## 值得參考的專案

| 專案 | 可參考的地方 | 授權 |
|---|---|---|
| [RealCorebb/bbPOV-P](https://github.com/RealCorebb/bbPOV-P)（269★） | 中文，ESP32，2 條燈各 80 顆，每圈 320 格，含影片轉檔與串流 | 沒有授權檔 |
| [jnweiger/led-hologram-propeller](https://github.com/jnweiger/led-hologram-propeller)（54★） | 市售 224 燈全息風扇的極座標轉檔 | GPL-2.0 |
| [aleksei-severin/POV_Wheel_Display](https://github.com/aleksei-severin/POV_Wheel_Display)（48★） | 裝在單車輪上，ESP32-S3，6 臂 528 顆 SK9822，每圈 360 格，韌體很完整 | PolyForm Noncommercial 1.0.0，限非商業使用 |
| [lhm0/rotating_sphere](https://github.com/lhm0/rotating_sphere)（47★） | 球形顯示，無線供電線圈和馬達供電的電路、機構都公開 | CC BY-NC-SA 4.0，限非商業使用 |
| [usedhondacivic/ECE-4760-POV-Display](https://github.com/usedhondacivic/ECE-4760-POV-Display)（12★） | Pico W 加 APA102，有機構 STL、KiCad 電路和[完整報告](https://michael-crum.com/pov_display/) | 沒有授權檔 |
| [arttupii/pov_led_globe](https://github.com/arttupii/pov_led_globe)（5★） | ESP32、APA102、霍爾感測器，支援 UDP 即時傳圖，程式較小 | MIT |

和我們的配置最接近的是 bbPOV-P 和 POV_Wheel_Display。

## 對本專案的影響

### 20 MHz SPI 與每圈 360 格可行

POV_Wheel_Display 在 ESP32-S3 上用 20 MHz SPI 推一整串 528 顆 SK9822，也是每圈 360 格。我們的設定相同，每條資料線只推 54 顆，負擔輕得多。這不代表我們選的燈條一定穩定，仍要實測。

### APA102-2020 有 PWM 風險

bbPOV-P 作者提醒，部分 APA102-2020 版本的 PWM 不夠快。本專案的[建議原型](README.md)用的正是 APA102-2020。

- 下單前先問賣家晶片版本，或先買一小段測試。
- 作者列的替代品是 HD107S-2020，依他讀的資料表，PWM 約 27 kHz。
- 目前還沒找到 200 顆/m 的 HD107S-2020 燈條。

### 定位方式

POV_Wheel_Display 每支臂各有一個霍爾感測器，並預測轉速變化，因為單車會一直加減速。我們的馬達轉速穩定，先用一個感測器應該就夠。

## 授權注意事項

- **沒有授權檔：** 預設不能複製程式碼，只能參考做法。
- **限非商業使用：** 成品若要販售，不能沿用。
- **GPL-2.0：** 沿用程式碼再散布時，必須以相同授權公開原始碼。
- **MIT：** 限制最少，保留授權聲明即可。

## 市售風扇的替代軟體

如果改買成品，可以用開源的 [trackerr/p56-studio](https://github.com/trackerr/p56-studio)（MIT）控制。它只支援 P56／Holoscope 系列。
