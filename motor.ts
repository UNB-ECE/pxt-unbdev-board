/**
 * Motor-driver blocks for the integrated UNBdev.board.
 *
 * The controller commands intentionally retain the Brilliant Labs b.Board
 * motor wire format so they work with the UNBdev.board controller firmware.
 */
//% weight=98 color=#9E4894 icon="\uf085" block="UNBdev.board motors"
namespace UNBdevMotor {
    enum MotorFunction {
        Enable = 1,
        Set = 2
    }

    /** Motor-driver power state. */
    export enum State {
        //% block="enabled"
        Enabled = 1,
        //% block="disabled"
        Disabled = 0
    }

    /** Motor output channel. */
    export enum Motor {
        //% block="left"
        Left = 1,
        //% block="right"
        Right = 2
    }

    /** Motor direction. */
    export enum Direction {
        //% block="forward"
        Forward = 1,
        //% block="backward"
        Backward = 2,
        //% block="brake"
        Brake = 0
    }

    function safeSpeed(speed: number): number {
        return Math.round(Math.constrain(speed, 0, 100))
    }

    function safeDuration(duration: number): number {
        return Math.max(0, Math.round(duration))
    }

    // Commanded state, kept for simulator snapshots. Hardware behavior is
    // unchanged: the controller receives exactly the payloads it always did.
    let simDriverEnabled = false
    let simLeftDirection = Direction.Brake
    let simLeftSpeed = 0
    let simRightDirection = Direction.Brake
    let simRightSpeed = 0

    //% blockHidden=true
    export function simEnabled(): boolean {
        return simDriverEnabled
    }

    //% blockHidden=true
    export function simDirection(motor: Motor): Direction {
        return motor == Motor.Left ? simLeftDirection : simRightDirection
    }

    //% blockHidden=true
    export function simSpeed(motor: Motor): number {
        return motor == Motor.Left ? simLeftSpeed : simRightSpeed
    }

    /** Build a motor payload for compile-time protocol tests. */
    //% blockHidden=true
    export function buildPayload(motor: Motor, direction: Direction,
        speed: number): Buffer {
        if (direction == Direction.Brake) {
            return pins.createBufferFromArray([motor, Direction.Brake])
        }
        return pins.createBufferFromArray([motor, direction, safeSpeed(speed)])
    }

    function send(motor: Motor, direction: Direction, speed: number, board: number): void {
        const commandedSpeed = direction == Direction.Brake ? 0 : safeSpeed(speed)
        if (motor == Motor.Left) {
            simLeftDirection = direction
            simLeftSpeed = commandedSpeed
        } else {
            simRightDirection = direction
            simRightSpeed = commandedSpeed
        }

        UNBdevBoard.sendBuffer(
            UNBdevBoard.Pin.PWM,
            UNBdevBoard.Module.Motor,
            MotorFunction.Set,
            buildPayload(motor, direction, speed),
            board as UNBdevBoard.Board,
            UNBdevBoard.Port.BuiltIn
        )
        UNBdevSimx.sendMotor(motor, direction, commandedSpeed)
    }

    /** Enable or disable the integrated motor driver. */
    //% block="motor driver $state"
    //% blockNamespace=UNBDev subcategory="Motor"
    //% weight=100
    //% help=github:unbdev-board/docs/reference/motors/enable
    export function enable(state: State, board: number = 0): void {
        UNBdevBoard.sendData(
            UNBdevBoard.Pin.PWM,
            UNBdevBoard.Module.Motor,
            MotorFunction.Enable,
            [state],
            board as UNBdevBoard.Board,
            UNBdevBoard.Port.BuiltIn
        )
        simDriverEnabled = state == State.Enabled
        UNBdevSimx.sendMotorEnabled(simDriverEnabled)
    }

    /** Run one motor in an explicit direction at 0-100 percent speed. */
    //% block="run $motor motor $direction at $speed \\%"
    //% speed.min=0 speed.max=100 speed.defl=50
    //% speed.shadow="speedPicker"
    //% blockNamespace=UNBDev subcategory="Motor"
    //% weight=95
    //% help=github:unbdev-board/docs/reference/motors/run
    export function run(motor: Motor, direction: Direction, speed: number, board: number = 0): void {
        send(motor, direction, speed, board)
    }

    /** Set one motor using signed speed (-100 backward to 100 forward). */
    //% block="set $motor motor speed to $speed \\%"
    //% speed.min=-100 speed.max=100 speed.defl=50
    //% speed.shadow="speedPicker"
    //% blockNamespace=UNBDev subcategory="Motor"
    //% weight=90
    //% help=github:unbdev-board/docs/reference/motors/set-speed
    export function setSpeed(motor: Motor, speed: number, board: number = 0): void {
        speed = Math.round(Math.constrain(speed, -100, 100))
        if (speed == 0) send(motor, Direction.Brake, 0, board)
        else send(motor, speed > 0 ? Direction.Forward : Direction.Backward,
            Math.abs(speed), board)
    }

    /** Set both motors using signed speed (-100 backward to 100 forward). */
    //% block="set both motor speeds to $speed \\%"
    //% speed.min=-100 speed.max=100 speed.defl=50
    //% speed.shadow="speedPicker"
    //% blockNamespace=UNBDev subcategory="Motor"
    //% weight=85
    //% help=github:unbdev-board/docs/reference/motors/set-both-speeds
    export function setBothSpeeds(speed: number, board: number = 0): void {
        setSpeed(Motor.Left, speed, board)
        setSpeed(Motor.Right, speed, board)
    }

    /** Run one motor for a duration, then brake it. */
    //% block="run $motor motor at $speed \\% for $duration ms"
    //% speed.min=-100 speed.max=100 speed.defl=50
    //% speed.shadow="speedPicker"
    //% duration.min=0 duration.defl=1000
    //% duration.shadow="timePicker"
    //% blockNamespace=UNBDev subcategory="Motor"
    //% weight=80
    //% help=github:unbdev-board/docs/reference/motors/run-for
    export function runFor(motor: Motor, speed: number, duration: number, board: number = 0): void {
        setSpeed(motor, speed, board)
        basic.pause(safeDuration(duration))
        stop(motor, board)
    }

    /** Run both motors for a duration, then brake both. */
    //% block="run both motors at $speed \\% for $duration ms"
    //% speed.min=-100 speed.max=100 speed.defl=50
    //% speed.shadow="speedPicker"
    //% duration.min=0 duration.defl=1000
    //% duration.shadow="timePicker"
    //% blockNamespace=UNBDev subcategory="Motor"
    //% weight=75
    //% help=github:unbdev-board/docs/reference/motors/run-both-for
    export function runBothFor(speed: number, duration: number, board: number = 0): void {
        setBothSpeeds(speed, board)
        basic.pause(safeDuration(duration))
        stopAll(board)
    }

    /** Brake one motor. */
    //% block="stop $motor motor"
    //% blockNamespace=UNBDev subcategory="Motor"
    //% weight=70
    //% help=github:unbdev-board/docs/reference/motors/stop
    export function stop(motor: Motor, board: number = 0): void {
        send(motor, Direction.Brake, 0, board)
    }

    /** Brake both motors. */
    //% block="stop all motors"
    //% blockNamespace=UNBDev subcategory="Motor" advanced=true
    //% weight=65
    //% help=github:unbdev-board/docs/reference/motors/stop-all
    export function stopAll(board: number = 0): void {
        stop(Motor.Left, board)
        stop(Motor.Right, board)
    }
}
