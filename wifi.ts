/** ESP32 Wi-Fi and MQTT support over the UNBdev.board built-in UART. */
//% color=#9E4894 icon="\uf1eb" block="UNBdev.board Wi-Fi"
namespace UNBdevBoardWiFi {
    export enum DataType {
        //% block="number"
        Number,
        //% block="text"
        Text
    }

    export enum ErrorCode {
        None, Timeout, Rejected, NotConnected, InvalidArgument,
        MalformedResponse, PacketTooLarge
    }

    class Subscription {
        constructor(public topic: string, public type: DataType,
            public handler: (value: any) => void, public board: number) { }
    }

    const PORT = UNBdevBoard.Port.BuiltIn
    const TIMEOUT = 30000
    let error = ErrorCode.None
    let response: string[] = []
    let rx: string[] = []
    let connected: boolean[] = []
    let subscriptions: Subscription[] = []
    let eventStarted: boolean[] = []
    let pingStarted: boolean[] = []
    let commandActive = false

    function fail(value: ErrorCode): boolean {
        error = value
        return false
    }

    function valid(value: string): boolean {
        return value != null && value.length > 0 && value.indexOf("\r") < 0 && value.indexOf("\n") < 0
    }

    function available(board: number = 0): string {
        return UNBdevBoard.uartAvailable(board as UNBdevBoard.Board, PORT) > 0
            ? UNBdevBoard.uartReadString(board as UNBdevBoard.Board, PORT) : ""
    }

    function waitFor(expected: string, timeout: number, board: number = 0): boolean {
        const start = input.runningTime()
        response[board] = ""
        while (input.runningTime() - start < timeout) {
            response[board] += available(board)
            if (response[board].indexOf(expected) >= 0) {
                error = ErrorCode.None
                return true
            }
            if (response[board].indexOf("ERROR") >= 0 || response[board].indexOf("FAIL") >= 0)
                return fail(ErrorCode.Rejected)
            basic.pause(20)
        }
        return fail(ErrorCode.Timeout)
    }

    function command(text: string, expected: string, timeout: number, board: number = 0): boolean {
        commandActive = true
        UNBdevBoard.uartClear(board as UNBdevBoard.Board, PORT)
        UNBdevBoard.uartWriteString(text + "\r\n", board as UNBdevBoard.Board, PORT)
        const result = waitFor(expected, timeout, board)
        commandActive = false
        return result
    }

    //% blockHidden=true
    export function buildConnectPacket(clientId: string): Buffer {
        if (!valid(clientId)) return pins.createBuffer(0)
        const clientBytes = control.createBufferFromUTF8(clientId)
        if (clientBytes.length > 115) return pins.createBuffer(0)
        const remaining = clientBytes.length + 12
        const packet = pins.createBuffer(remaining + 2)
        let i = 0
        packet.setUint8(i++, 0x10); packet.setUint8(i++, remaining)
        packet.setUint8(i++, 0); packet.setUint8(i++, 4)
        packet.write(i, control.createBufferFromUTF8("MQTT")); i += 4
        packet.setUint8(i++, 4); packet.setUint8(i++, 2)
        packet.setUint8(i++, 0); packet.setUint8(i++, 60)
        packet.setUint8(i++, 0); packet.setUint8(i++, clientBytes.length)
        packet.write(i, clientBytes)
        return packet
    }

    //% blockHidden=true
    export function buildPublishPacket(topic: string, payload: string): Buffer {
        if (!valid(topic) || payload == null) return pins.createBuffer(0)
        const topicBytes = control.createBufferFromUTF8(topic)
        const payloadBytes = control.createBufferFromUTF8(payload)
        const remaining = 2 + topicBytes.length + payloadBytes.length
        if (remaining >= 127) return pins.createBuffer(0)
        const packet = pins.createBuffer(remaining + 2)
        packet.setUint8(0, 0x30); packet.setUint8(1, remaining)
        packet.setUint8(2, topicBytes.length >> 8); packet.setUint8(3, topicBytes.length & 0xff)
        packet.write(4, topicBytes)
        packet.write(4 + topicBytes.length, payloadBytes)
        return packet
    }

    //% blockHidden=true
    export function buildSubscribePacket(topic: string): Buffer {
        if (!valid(topic)) return pins.createBuffer(0)
        const topicBytes = control.createBufferFromUTF8(topic)
        if (topicBytes.length + 5 >= 127) return pins.createBuffer(0)
        const packet = pins.createBuffer(topicBytes.length + 7)
        packet.setUint8(0, 0x82); packet.setUint8(1, topicBytes.length + 5)
        packet.setUint8(2, 0); packet.setUint8(3, 1)
        packet.setUint8(4, topicBytes.length >> 8); packet.setUint8(5, topicBytes.length & 0xff)
        packet.write(6, topicBytes)
        packet.setUint8(packet.length - 1, 0)
        return packet
    }

    function send(packet: Buffer, board: number = 0): boolean {
        if (!packet || packet.length == 0) return fail(ErrorCode.PacketTooLarge)
        if (!command("AT+CIPSEND=0," + packet.length, ">", TIMEOUT, board)) return false
        commandActive = true
        UNBdevBoard.uartClear(board as UNBdevBoard.Board, PORT)
        UNBdevBoard.uartWriteBuffer(packet, board as UNBdevBoard.Board, PORT)
        const result = waitFor("SEND OK", TIMEOUT, board)
        commandActive = false
        return result
    }

    // Wait for an MQTT acknowledgement wrapped by ESP-AT +IPD. SEND OK alone
    // confirms only UART-to-ESP transmission, not broker acceptance.
    function waitForAck(packetType: number, timeout: number, board: number = 0): boolean {
        commandActive = true
        const result = waitForAckExclusive(packetType, timeout, board)
        commandActive = false
        return result
    }

    // Keep every return inside this helper so the wrapper always releases the
    // UART dispatcher guard, including malformed, rejected, and timeout paths.
    function waitForAckExclusive(packetType: number, timeout: number, board: number = 0): boolean {
        let pending = response[board]
        const start = input.runningTime()
        while (input.runningTime() - start < timeout) {
            pending += available(board)
            const ipd = pending.indexOf("+IPD,0,")
            if (ipd < 0) { basic.pause(20); continue }
            const colon = pending.indexOf(":", ipd)
            if (colon < 0) { basic.pause(20); continue }
            const size = parseInt(pending.substr(ipd + 7, colon - ipd - 7))
            if (isNaN(size) || size <= 0) return fail(ErrorCode.MalformedResponse)
            if (pending.length < colon + 1 + size) { basic.pause(20); continue }
            const packet = pending.substr(colon + 1, size)
            const consumed = colon + 1 + size
            pending = pending.substr(consumed)
            if ((packet.charCodeAt(0) & 0xf0) != packetType) {
                rx[board] = (rx[board] || "") + "+IPD,0," + size + ":" + packet
                continue
            }
            if (packetType == 0x20) {
                if (packet.length != 4 || packet.charCodeAt(1) != 2)
                    return fail(ErrorCode.MalformedResponse)
                if (packet.charCodeAt(3) != 0) return fail(ErrorCode.Rejected)
            } else if (packetType == 0x90) {
                if (packet.length < 5 || packet.charCodeAt(packet.length - 1) != 0)
                    return fail(ErrorCode.Rejected)
            }
            if (pending.length > 0) rx[board] = (rx[board] || "") + pending
            error = ErrorCode.None
            return true
        }
        return fail(ErrorCode.Timeout)
    }

    /** Connect using credentials supplied by this MakeCode project. */
    //% blockId=unb_wifi_connect
    //% block="UNBdev.board connect to Wi-Fi $ssid with password $password"
    //% blockNamespace=UNBDev subcategory="WiFi" weight=100
    //% help=github:unbdev-board/docs/reference/wifi/connect-wi-fi
    export function connectWiFi(ssid: string, password: string, board: number = 0): boolean {
        if (!valid(ssid) || !valid(password) || ssid.indexOf("\"") >= 0 ||
            password.indexOf("\"") >= 0 || ssid.indexOf("\\") >= 0 ||
            password.indexOf("\\") >= 0) return fail(ErrorCode.InvalidArgument)
        UNBdevBoard.setPinDirection(UNBdevBoard.Pin.CS,
            UNBdevBoard.PinDirection.Output, board as UNBdevBoard.Board, PORT)
        UNBdevBoard.digitalWrite(UNBdevBoard.Pin.CS, 0, board as UNBdevBoard.Board, PORT)
        UNBdevBoard.digitalWrite(UNBdevBoard.Pin.CS, 1, board as UNBdevBoard.Board, PORT)
        basic.pause(1000)
        if (!command("AT+CWMODE=1", "OK", TIMEOUT, board) ||
            !command("AT+CIPMUX=1", "OK", TIMEOUT, board)) return false
        // This credential-bearing command is neither retained nor logged.
        if (!command("AT+CWJAP=\"" + ssid + "\",\"" + password + "\"", "OK", TIMEOUT, board)) return false
        return isConnected(board)
    }

    //% blockId=unb_wifi_is_connected
    //% block="UNBdev.board Wi-Fi is connected"
    //% blockNamespace=UNBDev subcategory="WiFi" weight=90
    //% help=github:unbdev-board/docs/reference/wifi/is-connected
    export function isConnected(board: number = 0): boolean {
        if (!command("AT+CIPSTATUS", "OK", TIMEOUT, board)) return false
        const marker = response[board].indexOf("STATUS:")
        if (marker < 0 || marker + 7 >= response[board].length) return fail(ErrorCode.MalformedResponse)
        const status = parseInt(response[board].substr(marker + 7, 1))
        if (status == 2 || status == 3) { error = ErrorCode.None; return true }
        return fail(ErrorCode.NotConnected)
    }

    //% blockId=unb_wifi_disconnect
    //% block="UNBdev.board disconnect Wi-Fi"
    //% blockNamespace=UNBDev subcategory="WiFi" weight=80
    //% help=github:unbdev-board/docs/reference/wifi/disconnect
    export function disconnect(board: number = 0): boolean {
        connected[board] = false
        return command("AT+CWQAP", "OK", TIMEOUT, board)
    }

    //% blockId=unb_wifi_restart
    //% block="UNBdev.board restart Wi-Fi"
    //% blockNamespace=UNBDev subcategory="WiFi" weight=70 advanced=true
    //% help=github:unbdev-board/docs/reference/wifi/restart
    export function restart(board: number = 0): boolean {
        connected[board] = false
        const result = command("AT+RST", "ready", 10000, board)
        basic.pause(500)
        return result
    }

    /** Query the ESP32 AT firmware identification text (`AT+GMR`). */
    //% blockId=unb_wifi_firmware_version
    //% block="UNBdev.board Wi-Fi firmware version"
    //% blockNamespace=UNBDev subcategory="WiFi" weight=60 advanced=true
    //% help=github:unbdev-board/docs/reference/wifi/firmware-version
    export function firmwareVersion(board: number = 0): string {
        if (!command("AT+GMR", "OK", 3000, board)) return ""
        let value = response[board]
        const echo = value.indexOf("AT+GMR")
        if (echo >= 0) value = value.substr(echo + 6)
        const ok = value.indexOf("\r\nOK")
        if (ok >= 0) value = value.substr(0, ok)
        while (value.length > 0 && (value.charAt(0) == "\r" || value.charAt(0) == "\n"))
            value = value.substr(1)
        return value
    }

    /** MQTT 3.1.1 anonymous clean session over TCP port 1883. */
    //% blockId=unb_mqtt_connect
    //% block="UNBdev.board MQTT connect to server $server"
    //% blockNamespace=UNBDev subcategory="WiFi" weight=55
    //% help=github:unbdev-board/docs/reference/wifi/connect-mqtt
    export function connectMQTT(server: string, board: number = 0): boolean {
        if (!valid(server) || server.indexOf("\"") >= 0) return fail(ErrorCode.InvalidArgument)
        if (!isConnected(board)) return false
        if (!command("AT+CIPSTART=0,\"TCP\",\"" + server + "\",1883,30", "OK", TIMEOUT, board)) return false
        if (!send(buildConnectPacket(control.deviceSerialNumber().toString()), board)) return false
        if (!waitForAck(0x20, TIMEOUT, board)) return false
        connected[board] = true
        for (let i = 0; i < subscriptions.length; i++) {
            if (subscriptions[i].board == board && !subscribe(subscriptions[i].topic, board)) {
                connected[board] = false
                return false
            }
        }
        startPing(board)
        return true
    }

    //% blockId=unb_mqtt_publish
    //% block="UNBdev.board MQTT publish $data to topic $topic"
    //% blockNamespace=UNBDev subcategory="WiFi" weight=50
    //% help=github:unbdev-board/docs/reference/wifi/publish
    export function publish(topic: string, data: any, board: number = 0): boolean {
        if (!connected[board]) return fail(ErrorCode.NotConnected)
        let value = ""
        if (typeof data == "string") value = data
        else if (typeof data == "number") value = data.toString()
        else return fail(ErrorCode.InvalidArgument)
        const result = send(buildPublishPacket(topic, value), board)
        if (!result) connected[board] = false
        return result
    }

    function subscribe(topic: string, board: number = 0): boolean {
        if (!connected[board]) return fail(ErrorCode.NotConnected)
        if (!send(buildSubscribePacket(topic), board)) return false
        return waitForAck(0x90, TIMEOUT, board)
    }

    //% blockId=unb_mqtt_on_message
    //% block="on UNBdev.board MQTT $type received $value from topic $topic"
    //% draggableParameters=variable blockAllowMultiple=1 afterOnStart=true
    //% blockNamespace=UNBDev subcategory="WiFi" weight=45
    //% help=github:unbdev-board/docs/reference/wifi/on-message
    export function onMessage(topic: string, type: DataType,
        handler: (value: any) => void, board: number = 0): void {
        if (!valid(topic) || !handler) { error = ErrorCode.InvalidArgument; return }
        subscriptions.push(new Subscription(topic, type, handler, board))
        if (!eventStarted[board]) {
            UNBdevBoard.enableEvent(UNBdevBoard.EventMask.UartReceive, board as UNBdevBoard.Board, PORT)
            control.onEvent(UNBdevBoard.eventBusSource(board as UNBdevBoard.Board, PORT,
                UNBdevBoard.EventIndex.UartReceive), 0, function () { dispatch(board) })
            eventStarted[board] = true
        }
        if (connected[board]) subscribe(topic, board)
    }

    function dispatch(board: number = 0): void {
        if (commandActive) return
        rx[board] = (rx[board] || "") + available(board)
        if (rx[board].length > 768) rx[board] = ""
        while (parseOne(board)) { }
    }

    function parseOne(board: number = 0): boolean {
        const ipd = rx[board].indexOf("+IPD,0,")
        if (ipd < 0) return false
        const colon = rx[board].indexOf(":", ipd)
        if (colon < 0) return false
        const size = parseInt(rx[board].substr(ipd + 7, colon - ipd - 7))
        if (isNaN(size) || size <= 0) {
            rx[board] = rx[board].substr(colon + 1); error = ErrorCode.MalformedResponse
            return rx[board].length > 0
        }
        if (rx[board].length < colon + 1 + size) return false
        const packet = rx[board].substr(colon + 1, size)
        rx[board] = rx[board].substr(colon + 1 + size)
        if (packet.length < 4 || (packet.charCodeAt(0) & 0xf0) != 0x30) {
            error = ErrorCode.MalformedResponse; return rx[board].length > 0
        }
        const length = packet.charCodeAt(2) * 256 + packet.charCodeAt(3)
        if (length <= 0 || 4 + length > packet.length) {
            error = ErrorCode.MalformedResponse; return rx[board].length > 0
        }
        const topic = packet.substr(4, length)
        const payload = packet.substr(4 + length)
        for (let i = 0; i < subscriptions.length; i++) {
            const item = subscriptions[i]
            if (item.topic == topic && item.board == board)
                item.handler(item.type == DataType.Number ? parseFloat(payload) : payload)
        }
        error = ErrorCode.None
        return rx[board].length > 0
    }

    function startPing(board: number = 0): void {
        if (pingStarted[board]) return
        pingStarted[board] = true
        control.runInParallel(function () {
            while (pingStarted[board]) {
                basic.pause(30000)
                if (connected[board] && !send(pins.createBufferFromArray([0xc0, 0]), board)) connected[board] = false
            }
        })
    }

    //% blockId=unb_wifi_last_error
    //% block="UNBdev.board Wi-Fi last error"
    //% blockNamespace=UNBDev subcategory="WiFi" weight=40 advanced=true
    //% help=github:unbdev-board/docs/reference/wifi/last-error
    export function lastError(): ErrorCode { return error }
}
