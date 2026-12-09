# UNBdev.board simulator panel

The editor loads a companion panel for this extension (a MakeCode simulator
extension, or _simx_). It is a separate iframe beside the micro:bit simulator,
not a replacement for it: the micro:bit display, buttons, touch logo and
speaker stay in the main simulator.

## What is simulated

| Feature | Behaviour |
| --- | --- |
| Five BLiXel LEDs | Colour and brightness follow the last display command (`set all`, `set pixel`, `clear`, `set brightness`, `shift`, `rotate`, `show bar graph`) |
| Motor driver | Enabled/disabled state, each motor's commanded direction and 0-100 speed, including brake |

The panel shows the **commanded** state, not measured hardware behaviour. It
does not prove that the controller drove the LEDs or motors correctly, and it
does not model brightness non-linearity. Validate real behaviour on the board.

## What is not simulated

- micro:bit 5x5 display, buttons A/B, reset, logo touch, speaker (use the main
  simulator)
- Microphone, Wi-Fi/MQTT, Click A/B modules, ESP32/UART, OLED, CAN, servos
- Motor physics, encoders, current, or feedback of any kind

These are listed as "not simulated" in the panel so the limitation is visible
to students rather than implied.

## Protocol

The extension sends UTF-8 JSON over the `control.simmessages` channel
`unb-ece/pxt-unbdev-board`. The channel must equal the approved-repo key in the
editor configuration; a mismatch means the panel never loads.

Version 1 messages:

- extension to panel: `init`, `blixel`, `motor`, `motor-enable`, `state`
- panel to extension: `ready` (the extension replies with a full `state`)

The panel is created lazily when the extension sends its first message, so the
`ready`/`state` exchange is what guarantees the panel does not miss the
program's initial state.

## Hardware builds

All simulator calls live in functions marked `//% shim=TD_NOOP`. Native builds
erase those function bodies and calls, so the extension's hardware behaviour
and generated code are unchanged. `pxt test` compiles a native build; an
unresolved simulator API would fail that build.
