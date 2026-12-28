# Shared reader and focus source provenance

The shared generic Blood reader and navigation modules are included here. A source comment has been normalised for portable distribution; computational code is unchanged. The native app compiles this same source to an offline scalar JavaScript adapter to satisfy restricted host CSP; the website uses its native Wasm.

Licensed fonts and nonmusical dry clicks are included, embedded without a remote request; see LICENSES. Exact asset SHA-256 values:

- `manrope-cyrillic-ext-wght-normal.1dtltwig2y3wh.woff2` de37de877dc17e4577341fa68bb5cb526b53d54cb29721e674208546a3c7849d
- `manrope-cyrillic-wght-normal.1hmx3sz6swr8m.woff2` c268b459a9329e59fecf39a17618efd44c71735532048d60b12aab76a8c14914
- `manrope-greek-wght-normal.37b2k1x9f-55d.woff2` 2fb2e8cbfd52ae46179a8b6024eb162f1f9c6de3d22d6e3a30d8f395de7220be
- `manrope-vietnamese-wght-normal.3xvzy9_grgcx4.woff2` 6bbb044ab420e07edb0a3042d2eb314b85e83a0182e945a15ab3b9092668dfd5
- `manrope-latin-ext-wght-normal.0-hru0xfwhnbp.woff2` 3911b66d9f2e005a4b989223405d0e5032619c668597ba467cc76a23c8fffcfb
- `manrope-latin-wght-normal.1p_a2k8qd5zhp.woff2` a30ddcd349703aff7464c34bef3fffdff405ee50c113440d7c8693c02d210972
- `dm-sans-latin-ext-wght-normal.0hiocdn10l05a.woff2` a5d38fe99f930275684999b462c7123faa063d9e44e73b4b241723d884aa0f49
- `dm-sans-latin-wght-normal.0tm8u-h63rec8.woff2` 9fea608a947e67020c33cad9a6fe3d60c54119dfb8cff87768a8117a15ed7543
- `soft-letter1.wav` 832ec684107635a998d5274ecd443ca3f1fceb88faeb98bd51fc22a3cafa2688
- `soft-letter2.wav` c6f94aff5e8f13e160e381d4e3f699e3ba1fd4a7780f0499dab391d1f1a7325f
- `soft-letter3.wav` cb959f7d7ad03aa3324fc43f65ab37dd8a5a114e1908ed725bbdb6af58321d8d
- `soft-button1.wav` 0c99e067c8e42ed9da80800097c3e58dee6306126e7762e56cb217d755ae39f2
- `click-letter1.wav` 1a44eb34e5b43ce26fcc6d437cfb8ce586bcafcce7a727011ae98e87cb8d8d2a

## Exact current native reader ABI

- Source `reading.blood`: SHA-256 `ef390feb9c32a3c1db22822ace7987898844aa3f46355856cc7299bc92063348`; navigation `d6d873ec9f072e36c450e58a583b8600fa0098944bf2f60b75c0a3402bb0c470` (identical to prior navigation).
- Website native WebAssembly SHA-256 `38e94145b6852ec93b8707ef759d3b4ea22972ee7aed0dd034fed1436d58ab1c`. Official Blood 0.0.25 (store vintage e480e909), Clang 19.1.7 target `wasm32-unknown-unknown`, `BLOOD_CPU=-mno-simd128 BLOOD_DAEMON=0 BLOOD_STD_STORE=0`; fresh compiler DB loads the same source + upstream std and navigation then builds `reading --cdylib`. Scalar SHA-256 `b14d8bb5f1107ba753b02f92c1d4f09cc49338e8027297514a63e9e8168c58b0`, zero imports. Binaryen `wasm2js --all-features --disable-tail-call -Oz --pedantic`, wrapped in lazy zero-import `createReadingRuntime` factory and minified via esbuild. Static JavaScript SHA-256 `2572d0224a36b7be8d4c491157bd843657aee876571f7f2eeccadfe514e2e754`; no runtime wasm/eval/network required in native host.
- Actual differential verification: 256 public and fictional multilingual/semantic paragraphs, 1,792 ABI operations (five structural widths and two token APIs), 3,584 exact raw byte-range comparisons between canonical web Wasm, scalar Wasm, generated JS; zero mismatches. Example key-only prefixes `fie`/`verifi`/`rea` from `field verification ready`; filler words excluded. The adapter excludes a whole Bionic prefix if any part intersects a semantic color token; visible Bionic weight 550. Both reading modes are always enabled; no testing controls appear in Inbox.

## Phone focus shared component

`worker/phone-focus.js` is the generic pointer/geometry/morph/recognition engine shared with the web implementation. The native adapter supplies actual active scroller, semantic row selectors, recorded branch depth, dynamic authorized records, exact source actions and offline licensed PCM click decoding. The site's actual 43% focus line, 22px hysteresis, 165ms retarget from current rendered pose, 9px movement cancel, 280ms tap and 470ms deliberate hold thresholds, visible-only redirect, direct on fade, pointerless object bounding outline, true hierarchy palette/shape, actual audio and vibrate gates remain. Idle is 1100ms, fade 170ms, not the prior 2800/190; native audio is offline and unlocked only by intentional trusted activation. The shared core does not contain owner data or service identifiers. Future releases should reuse exact generic core and the shared Blood source rather than a second reader algorithm; browser/native SDK handling remains required for DOM, scroll, touch, modal, clipboard and audio/haptics. Do not claim a pure Blood app: the existing owner-authorized MCP/D1 Worker and the native browser/SDK integration remain JavaScript with Blood-authored reader compiled for the host.
