// Compile-time and pure framing tests for the shared UNBdev.board control
// layer. Every reachable assertion only exercises pure helpers or constant
// values; hardware-facing API examples stay unreachable so CI never performs
// controller I/O.

//
// Controller frame tests: verify the shared framing helper routes Click A and
// Click B and encodes command, module, function, pin, and payload bytes.
//
let emptyFrame = UNBdevBoard.buildFrame(
    UNBdevBoard.Board.Integrated,
    UNBdevBoard.Port.ClickA,
    UNBdevBoard.Pin.SDA,
    UNBdevBoard.Module.I2C,
    4
)

// An empty six-byte frame should carry the write command, Click A route, I2C
// module, function 4, and the SDA pin mask.
control.assert(emptyFrame.length == 6, "empty frame length")
control.assert(emptyFrame.getUint8(0) == 4, "write command")
control.assert(emptyFrame.getUint8(1) == 1, "Click A route")
control.assert(emptyFrame.getUint8(2) == UNBdevBoard.Module.I2C, "I2C module")
control.assert(emptyFrame.getUint8(3) == 4, "function ID")
control.assert(emptyFrame.getUint8(4) == 0, "pin low byte")
control.assert(emptyFrame.getUint8(5) == 4, "pin high byte")

// A frame with payload bytes should append them after the six-byte header and
// route to Click B with the chip-select pin.
let payload = pins.createBufferFromArray([0xaa, 0x55])
let dataFrame = UNBdevBoard.buildFrame(
    UNBdevBoard.Board.Integrated,
    UNBdevBoard.Port.ClickB,
    UNBdevBoard.Pin.CS,
    UNBdevBoard.Module.SPI,
    1,
    payload
)

// Verify the data frame length, Click B route, chip-select pin, and payload.
control.assert(dataFrame.length == 8, "data frame length")
control.assert(dataFrame.getUint8(1) == 2, "Click B route")
control.assert(dataFrame.getUint8(4) == 4, "chip-select pin")
control.assert(dataFrame.getUint8(6) == 0xaa, "payload byte 0")
control.assert(dataFrame.getUint8(7) == 0x55, "payload byte 1")

// The controller address setter accepts valid 7-bit addresses and ignores
// invalid ones rather than corrupting the configured address.
UNBdevBoard.setControllerAddress(0x2a)
control.assert(UNBdevBoard.getControllerAddress() == 0x2a, "valid address")
UNBdevBoard.setControllerAddress(0x01)
control.assert(UNBdevBoard.getControllerAddress() == 0x2a, "invalid address ignored")

//
// BLiXel colour and bar-graph tests: exercise the pure colour packing and
// count helpers without sending display requests.
//
let colour = UNBdevBLiXel.rgb(0x12, 0x34, 0x56)
control.assert(colour == 0x123456, "BLiXel RGB packing")
control.assert(UNBdevBLiXel.red(colour) == 0x12, "BLiXel red channel")
control.assert(UNBdevBLiXel.green(colour) == 0x34, "BLiXel green channel")
control.assert(UNBdevBLiXel.blue(colour) == 0x56, "BLiXel blue channel")
control.assert(UNBdevBLiXel.hsl(0, 99, 50) == 0xfe0101, "BLiXel HSL red")

// Bar-graph edge behavior clamps values outside the range, rounds the midpoint,
// and lights all pixels for a zero-width range at the boundary.
control.assert(UNBdevBLiXel.barGraphCount(-1, 100, 0) == 0, "graph clamps low")
control.assert(UNBdevBLiXel.barGraphCount(50, 100, 0) == 3, "graph rounds midpoint")
control.assert(UNBdevBLiXel.barGraphCount(101, 100, 0) == 5, "graph clamps high")
control.assert(UNBdevBLiXel.barGraphCount(5, 5, 5) == 5, "graph zero range high")
control.assert(UNBdevBLiXel.barGraphCount(4, 5, 5) == 0, "graph zero range low")

// Compile every public display operation without performing hardware I/O.
if (false) {
    UNBdevBLiXel.setAll(UNBdevBLiXel.colour(UNBdevBLiXelColour.Blue))
    UNBdevBLiXel.setPixel(UNBdevBLiXelIndex.Three, 0xff00ff)
    UNBdevBLiXel.clear()
    UNBdevBLiXel.setBrightness(50)
    UNBdevBLiXel.shift(1)
    UNBdevBLiXel.rotate(-1)
    UNBdevBLiXel.showBarGraph(50, 100, 0)
}

// Representative public microphone programs are kept unreachable so the
// package test compiles their APIs without issuing hardware I/O in CI.
if (false) {
    UNBdevBoardMic.setEnabled(UNBdevBoardMic.State.Enabled)
    UNBdevBoardMic.updateBaseline()
    UNBdevBoardMic.setThreshold(50)
    let level = UNBdevBoardMic.soundLevel()
    let reached = UNBdevBoardMic.thresholdReached()
    UNBdevBoardMic.clearThresholdFlag()
    UNBdevBoardMic.onLoudSound(function () {
        basic.showNumber(level)
        basic.showIcon(reached ? IconNames.Yes : IconNames.No)
    })
}

// Representative public Click calls are kept unreachable so the package test
// compiles all 11 signatures with the restored BoardID parameter and both Click
// sockets without performing any hardware I/O. The board argument must sit
// immediately before the socket argument, matching b.Board order.
if (false) {
    UNBdevClick.writePin(
        UNBdevClick.ClickPin.RST, 1,
        UNBdevClick.Socket.A, UNBdevClick.BoardID.Integrated)
    let clickDigital = UNBdevClick.digitalReadPin(
        UNBdevClick.ClickPin.INT,
        UNBdevClick.Socket.A, UNBdevClick.BoardID.Integrated)
    let clickAnalog = UNBdevClick.analogReadPin(
        UNBdevClick.AnalogSignal.AN,
        UNBdevClick.Socket.B, UNBdevClick.BoardID.Integrated)
    UNBdevClick.setPinMode(
        UNBdevClick.ClickPin.INT, UNBdevClick.PinMode.Input,
        UNBdevClick.Socket.B, UNBdevClick.BoardID.Integrated)
    UNBdevClick.setPinPull(
        UNBdevClick.ClickPin.INT, UNBdevClick.PinPull.Up,
        UNBdevClick.Socket.A, UNBdevClick.BoardID.Integrated)
    UNBdevClick.setPwmDuty(
        UNBdevClick.PwmSignal.PWM, 50,
        UNBdevClick.Socket.B, UNBdevClick.BoardID.Integrated)
    UNBdevClick.setPwmFrequency(
        UNBdevClick.PwmSignal.PWM, 1000,
        UNBdevClick.Socket.A, UNBdevClick.BoardID.Integrated)
    UNBdevClick.uartSendString(
        "HELLO", UNBdevClick.Socket.A, UNBdevClick.BoardID.Integrated)
    let clickText = UNBdevClick.uartReadString(
        UNBdevClick.Socket.B, UNBdevClick.BoardID.Integrated)
    let clickAvailable = UNBdevClick.uartDataAvailable(
        UNBdevClick.Socket.A, UNBdevClick.BoardID.Integrated)
    UNBdevClick.uartSetBaud(
        115200, UNBdevClick.Socket.B, UNBdevClick.BoardID.Integrated)
}

// Pure enum mapping check: the public Click board selector must expose the
// same value as the controller board enum (0) so routing preserves compatibility.
control.assert(UNBdevClick.BoardID.Integrated == 0, "Click BoardID is integrated board 0")
control.assert(UNBdevClick.BoardID.Integrated as number == UNBdevBoard.Board.Integrated as number,
    "Click BoardID matches control Board.Integrated")

//
// Motor payload tests: verify channel, direction, clamping, and payload length
// through pure builders.
//
let forwardMotor = UNBdevMotor.buildPayload(
    UNBdevMotor.Motor.Left,
    UNBdevMotor.Direction.Forward,
    120
)
control.assert(forwardMotor.length == 3, "motor run payload length")
control.assert(forwardMotor.getUint8(0) == 1, "left motor channel")
control.assert(forwardMotor.getUint8(1) == 1, "forward direction")
control.assert(forwardMotor.getUint8(2) == 100, "motor speed clamped")

// A brake stop uses a two-byte payload with no speed byte.
let stoppedMotor = UNBdevMotor.buildPayload(
    UNBdevMotor.Motor.Right,
    UNBdevMotor.Direction.Brake,
    75
)
control.assert(stoppedMotor.length == 2, "motor stop payload length")
control.assert(stoppedMotor.getUint8(0) == 2, "right motor channel")
control.assert(stoppedMotor.getUint8(1) == 0, "brake direction")

//
// Wi-Fi/MQTT packet builder tests: verify pure packet framing, UTF-8 length
// accounting, and oversized-payload rejection.
//
let mqttConnect = UNBdevBoardWiFi.buildConnectPacket("1234")
control.assert(mqttConnect.length == 18, "MQTT connect length")
control.assert(mqttConnect.getUint8(0) == 0x10, "MQTT connect header")
control.assert(mqttConnect.getUint8(9) == 2, "MQTT clean session")
control.assert(mqttConnect.getUint8(11) == 60, "MQTT keep alive")

// Publish packet uses QoS 0 and encodes the topic length at byte 3.
let mqttPublish = UNBdevBoardWiFi.buildPublishPacket("sensors/temp", "21")
control.assert(mqttPublish.getUint8(0) == 0x30, "MQTT publish QoS 0")
control.assert(mqttPublish.getUint8(3) == 12, "MQTT topic length")

// Subscribe packet uses the subscribe header and QoS 0 at the final byte.
let mqttSubscribe = UNBdevBoardWiFi.buildSubscribePacket("sensors/temp")
control.assert(mqttSubscribe.getUint8(0) == 0x82, "MQTT subscribe header")
control.assert(mqttSubscribe.getUint8(mqttSubscribe.length - 1) == 0,
    "MQTT subscribe QoS 0")

// UTF-8 topic and payload lengths must count encoded bytes, not characters.
let utf8Publish = UNBdevBoardWiFi.buildPublishPacket("temp/°C", "été")
control.assert(utf8Publish.getUint8(3) == control.createBufferFromUTF8("temp/°C").length,
    "UTF-8 topic byte length")
control.assert(utf8Publish.length == 4 + control.createBufferFromUTF8("temp/°C").length +
    control.createBufferFromUTF8("été").length, "UTF-8 publish packet length")

// A UTF-8 topic length is written at byte 5 of the subscribe packet.
let utf8Subscribe = UNBdevBoardWiFi.buildSubscribePacket("salle/été")
control.assert(utf8Subscribe.getUint8(5) == control.createBufferFromUTF8("salle/été").length,
    "UTF-8 subscribe byte length")

// Topics over the packet limit are rejected with a zero-length packet.
let oversized = ""
for (let i = 0; i < 128; i++) oversized += "x"
control.assert(UNBdevBoardWiFi.buildPublishPacket("topic", oversized).length == 0,
    "oversized packet rejected")

//
// Simulator protocol tests: pure JSON builders shared with the simx panel.
// These run on every build, so a channel or schema drift fails compilation tests.
//
control.assert(UNBdevSimx.channel() == "unb-ece/pxt-unbdev-board", "simx channel")
control.assert(UNBdevSimx.buildInitJson() ==
    '{"v":1,"type":"init","caps":["blixel","motors"]}', "simx init message")

// Simulated BLiXel JSON reports version, idle pixels, and full brightness.
let simBlixel = UNBdevSimx.buildBlixelJson()
control.assert(simBlixel.indexOf('"v":1') == 1, "simx blixel version")
control.assert(simBlixel.indexOf('"pixels":[0,0,0,0,0]') >= 0, "simx blixel idle pixels")
control.assert(simBlixel.indexOf('"brightness":255') >= 0, "simx blixel brightness")

// Simulated motor JSON reports side, direction, and clamped speed.
let simForward = UNBdevSimx.buildMotorJson(
    UNBdevMotor.Motor.Left, UNBdevMotor.Direction.Forward, 120)
control.assert(simForward.indexOf('"motor":"left"') >= 0, "simx motor side")
control.assert(simForward.indexOf('"direction":"forward"') >= 0, "simx motor direction")
control.assert(simForward.indexOf('"speed":100') >= 0, "simx motor speed clamped")

// A brake command emits zero speed regardless of the supplied speed value.
let simBrake = UNBdevSimx.buildMotorJson(
    UNBdevMotor.Motor.Right, UNBdevMotor.Direction.Brake, 75)
control.assert(simBrake.indexOf('"speed":0') >= 0, "simx brake speed zero")

// Motor-enabled state serializes as a boolean JSON property.
control.assert(UNBdevSimx.buildMotorEnabledJson(true).indexOf('"enabled":true') >= 0,
    "simx motor enabled")

// The default simulator state reports both motors idle in brake direction.
let simState = UNBdevSimx.buildStateJson()
control.assert(simState.indexOf('"type":"state"') >= 0, "simx state type")
control.assert(simState.indexOf('"enabled":false') >= 0, "simx motors idle")
control.assert(simState.indexOf('"left":{"direction":"brake","speed":0}') >= 0,
    "simx left motor idle")
control.assert(simState.indexOf('"right":{"direction":"brake","speed":0}') >= 0,
    "simx right motor idle")

// Representative public API program; deliberately not called because it
// requires physical hardware and project-supplied credentials.
function compileWiFiMqttProgram(ssid: string, password: string, server: string): void {
    // Only attempt the MQTT sequence after a successful Wi-Fi connection.
    if (UNBdevBoardWiFi.connectWiFi(ssid, password)) {
        UNBdevBoardWiFi.connectMQTT(server)
        // Subscribe to the classroom topic and echo received text to serial.
        UNBdevBoardWiFi.onMessage("classroom/status",
            UNBdevBoardWiFi.DataType.Text, function (value: string) {
                serial.writeLine(value)
            })
        // Announce this client as online on the classroom topic.
        UNBdevBoardWiFi.publish("classroom/status", "online")
    }
}
