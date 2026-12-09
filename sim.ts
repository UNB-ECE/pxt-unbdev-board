/**
 * Simulator-extension (simx) state reporting for the integrated UNBdev.board.
 *
 * The simulator panel is a companion iframe, not part of the board firmware.
 * Every function that touches `control.simmessages` is marked
 * `//% shim=TD_NOOP`, so native builds erase the body and the calls: the
 * panel can observe the program, but the program is unchanged on hardware.
 *
 * Only state the extension itself commands is reported. Native buttons,
 * the 5x5 display, servos, OLED, CAN, Click modules and the ESP32 path are
 * not visible here and must be presented as unsupported in the panel.
 */
namespace UNBdevSimx {
    /**
     * Must equal the approved-repo key in the target configuration and the
     * channel used by the simx app. Lowercase, exact.
     */
    export const CHANNEL = "unb-ece/pxt-unbdev-board"
    export const PROTOCOL_VERSION = 1

    const PIXEL_COUNT = 5

    function directionName(direction: number): string {
        if (direction == UNBdevMotor.Direction.Forward) return "forward"
        if (direction == UNBdevMotor.Direction.Backward) return "backward"
        return "brake"
    }

    function motorName(motor: number): string {
        return motor == UNBdevMotor.Motor.Left ? "left" : "right"
    }

    function clampByte(value: number): number {
        return Math.clamp(0, 255, Math.round(value))
    }

    function clampSpeed(value: number): number {
        return Math.clamp(0, 100, Math.round(value))
    }

    function pixelValue(index: number): number {
        const pixels = UNBdevBLiXel.simPixels()
        return UNBdevBLiXel.rgb(
            pixels.getNumber(NumberFormat.UInt8LE, index * 3),
            pixels.getNumber(NumberFormat.UInt8LE, index * 3 + 1),
            pixels.getNumber(NumberFormat.UInt8LE, index * 3 + 2))
    }

    function pixelsJson(): string {
        let json = "["
        for (let i = 0; i < PIXEL_COUNT; i++) {
            if (i > 0) json += ","
            json += pixelValue(i).toString()
        }
        return json + "]"
    }

    function brightnessJson(): string {
        return clampByte(UNBdevBLiXel.simBrightness()).toString()
    }

    function motorStateJson(direction: number, speed: number): string {
        const effectiveSpeed = direction == UNBdevMotor.Direction.Brake
            ? 0 : clampSpeed(speed)
        return '{"direction":"' + directionName(direction) +
            '","speed":' + effectiveSpeed.toString() + "}"
    }

    function envelope(type: string, body: string): string {
        return '{"v":' + PROTOCOL_VERSION.toString() +
            ',"type":"' + type + '",' + body + "}"
    }

    /** Channel name, exposed for protocol tests. */
    //% blockHidden=true
    export function channel(): string {
        return CHANNEL
    }

    /** Initial message; the panel answers with `ready` to request a snapshot. */
    //% blockHidden=true
    export function buildInitJson(): string {
        return envelope("init", '"caps":["blixel","motors"]')
    }

    /** Full BLiXel state after any operation that reaches `show()`. */
    //% blockHidden=true
    export function buildBlixelJson(): string {
        return envelope("blixel", '"pixels":' + pixelsJson() +
            ',"brightness":' + brightnessJson())
    }

    /** One motor command; brake always reports speed 0. */
    //% blockHidden=true
    export function buildMotorJson(motor: number, direction: number,
        speed: number): string {
        return envelope("motor", '"motor":"' + motorName(motor) +
            '","direction":"' + directionName(direction) +
            '","speed":' + clampSpeed(
                direction == UNBdevMotor.Direction.Brake ? 0 : speed).toString())
    }

    /** Motor-driver power state. */
    //% blockHidden=true
    export function buildMotorEnabledJson(enabled: boolean): string {
        return envelope("motor-enable", '"enabled":' + (enabled ? "true" : "false"))
    }

    /** Full snapshot, sent when the panel asks for it. */
    //% blockHidden=true
    export function buildStateJson(): string {
        return envelope("state",
            '"blixel":{"pixels":' + pixelsJson() +
            ',"brightness":' + brightnessJson() + '},' +
            '"motors":{"enabled":' +
            (UNBdevMotor.simEnabled() ? "true" : "false") + "," +
            '"left":' + motorStateJson(
                UNBdevMotor.simDirection(UNBdevMotor.Motor.Left),
                UNBdevMotor.simSpeed(UNBdevMotor.Motor.Left)) + "," +
            '"right":' + motorStateJson(
                UNBdevMotor.simDirection(UNBdevMotor.Motor.Right),
                UNBdevMotor.simSpeed(UNBdevMotor.Motor.Right)) + "}")
    }

    // Simulator-only from here down. TD_NOOP erases these bodies on native
    // builds, so `control.simmessages` never reaches the board firmware.

    //% shim=TD_NOOP
    function send(json: string): void {
        control.simmessages.send(CHANNEL, control.createBufferFromUTF8(json), false)
    }

    //% shim=TD_NOOP
    export function sendBlixel(): void {
        send(buildBlixelJson())
    }

    //% shim=TD_NOOP
    export function sendMotor(motor: number, direction: number, speed: number): void {
        send(buildMotorJson(motor, direction, speed))
    }

    //% shim=TD_NOOP
    export function sendMotorEnabled(enabled: boolean): void {
        send(buildMotorEnabledJson(enabled))
    }

    //% shim=TD_NOOP
    function sendState(): void {
        send(buildStateJson())
    }

    // Not marked TD_NOOP: a shim function cannot be passed as a value to
    // `onReceived`. It is only reachable from `register()`, whose body is
    // erased on native builds, and its only side effect is the TD_NOOP send.
    function handleMessage(message: Buffer): void {
        // The panel asks for a snapshot after it mounts. The initial message
        // can be lost when it creates the iframe, so this reply carries the
        // state the panel missed.
        const text = message.toString()
        if (text.indexOf('"ready"') >= 0)
            sendState()
    }

    //% shim=TD_NOOP
    export function register(): void {
        control.simmessages.onReceived(CHANNEL, handleMessage)
        send(buildInitJson())
    }

    register()
}
