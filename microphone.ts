/**
 * Student-facing controls for the microphone built into UNBdev.board.
 */
//% color=#9E4894 icon="\uf130" block="UNBdev.board microphone"
//% weight=490
namespace UNBdevBoardMic {
    const DEFAULT_THRESHOLD = 50

    enum MicrophoneFunction {
        SoundLevel = 1,
        SetThreshold = 2,
        ThresholdFlag = 3,
        ClearThresholdFlag = 4,
        Enable = 5,
        RmsLevel = 6,
        SetBaseline = 7
    }

    /** Whether the integrated microphone is enabled. */
    export enum State {
        //% block="disabled"
        Disabled = 0,
        //% block="enabled"
        Enabled = 1
    }

    let currentThreshold: number[] = []
    let initialized: boolean[] = []

    function command(functionId: MicrophoneFunction, data: number[] = null, board: number = 0): void {
        if (data) {
            UNBdevBoard.sendData(UNBdevBoard.Pin.AN,
                UNBdevBoard.Module.Microphone, functionId, data,
                board as UNBdevBoard.Board, UNBdevBoard.Port.BuiltIn)
        } else {
            UNBdevBoard.sendCommand(UNBdevBoard.Pin.AN,
                UNBdevBoard.Module.Microphone, functionId,
                board as UNBdevBoard.Board, UNBdevBoard.Port.BuiltIn)
        }
    }

    function read(functionId: MicrophoneFunction, board: number = 0): number {
        return UNBdevBoard.readData16(UNBdevBoard.Pin.AN,
            UNBdevBoard.Module.Microphone, functionId, null,
            board as UNBdevBoard.Board, UNBdevBoard.Port.BuiltIn)
    }

    function initialize(board: number): void {
        if (initialized[board]) return
        setEnabled(State.Enabled, board)
        initialized[board] = true
    }

    /** Enable or disable the microphone built into UNBdev.board. */
    //% blockId=unbdev_mic_enable
    //% block="UNBdev.board microphone $state"
    //% blockNamespace=UNBDev subcategory="Microphone"
    //% weight=60
    //% help=github:unbdev-board/docs/reference/microphone/set-enabled
    export function setEnabled(state: State, board: number = 0): void {
        setThreshold(currentThreshold[board] || DEFAULT_THRESHOLD, board)
        command(MicrophoneFunction.Enable, [state], board)
        updateBaseline(board)
    }

    /** Recalculate the microphone's ambient-sound baseline. */
    //% blockId=unbdev_mic_baseline
    //% block="update UNBdev.board microphone baseline"
    //% blockNamespace=UNBDev subcategory="Microphone" advanced=true
    //% weight=50
    //% help=github:unbdev-board/docs/reference/microphone/update-baseline
    export function updateBaseline(board: number = 0): void {
        command(MicrophoneFunction.SetBaseline, null, board)
    }

    /** Read the RMS sound level measured by the integrated microphone. */
    //% blockId=unbdev_mic_sound_level
    //% block="UNBdev.board sound level"
    //% blockNamespace=UNBDev subcategory="Microphone"
    //% weight=100
    //% help=github:unbdev-board/docs/reference/microphone/sound-level
    export function soundLevel(board: number = 0): number {
        initialize(board)
        return read(MicrophoneFunction.RmsLevel, board)
    }

    /** Set the sound level that raises a loud-sound event. */
    //% blockId=unbdev_mic_set_threshold
    //% block="set UNBdev.board sound threshold to $threshold"
    //% threshold.defl=50 threshold.min=1 threshold.max=65535
    //% blockNamespace=UNBDev subcategory="Microphone"
    //% weight=80
    //% help=github:unbdev-board/docs/reference/microphone/set-threshold
    export function setThreshold(threshold: number, board: number = 0): void {
        threshold = Math.round(Math.constrain(threshold, 1, 65535))
        currentThreshold[board] = threshold
        command(MicrophoneFunction.SetThreshold,
            [threshold & 0xff, (threshold >> 8) & 0xff], board)
    }

    /** Return true when the firmware's microphone threshold flag is set. */
    //% blockId=unbdev_mic_threshold_flag
    //% block="has UNBdev.board sound threshold been reached?"
    //% blockNamespace=UNBDev subcategory="Microphone"
    //% weight=40
    //% help=github:unbdev-board/docs/reference/microphone/threshold-reached
    export function thresholdReached(board: number = 0): boolean {
        return read(MicrophoneFunction.ThresholdFlag, board) == 1
    }

    /** Clear the firmware's microphone threshold flag. */
    //% blockId=unbdev_mic_clear_threshold_flag
    //% block="clear UNBdev.board sound threshold flag"
    //% blockNamespace=UNBDev subcategory="Microphone" advanced=true
    //% weight=30
    //% help=github:unbdev-board/docs/reference/microphone/clear-threshold-flag
    export function clearThresholdFlag(board: number = 0): void {
        command(MicrophoneFunction.ClearThresholdFlag, null, board)
    }

    /** Run a handler when the integrated microphone detects a loud sound. */
    //% blockId=unbdev_mic_on_loud_sound
    //% block="on UNBdev.board loud sound"
    //% blockAllowMultiple=0 afterOnStart=true
    //% blockNamespace=UNBDev subcategory="Microphone"
    //% weight=90
    //% help=github:unbdev-board/docs/reference/microphone/on-loud-sound
    export function onLoudSound(handler: () => void, board: number = 0): void {
        initialize(board)
        UNBdevBoard.enableEvent(UNBdevBoard.EventMask.MicrophoneThreshold,
            board as UNBdevBoard.Board, UNBdevBoard.Port.BuiltIn)
        control.onEvent(UNBdevBoard.eventBusSource(
            board as UNBdevBoard.Board,
            UNBdevBoard.Port.BuiltIn,
            UNBdevBoard.EventIndex.MicrophoneThreshold), 0, function () {
                handler()
                clearThresholdFlag(board)
            })
        clearThresholdFlag(board)
    }
}
