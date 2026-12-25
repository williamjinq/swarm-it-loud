// Listens to one yell: streams loudness and words as JSON lines, then exits.
import AVFoundation
import AppKit
import Speech

let args = CommandLine.arguments
guard args.count >= 3 else { exit(2) }
let out: FileHandle = {
    guard let pipe = FileHandle(forWritingAtPath: args[1]) else { exit(2) }
    return pipe
}()
try? FileManager.default.removeItem(atPath: args[1])  // open already; leave no pipe behind

@Sendable func say(_ fields: [String: Any]) {
    guard var line = try? JSONSerialization.data(withJSONObject: fields) else { return }
    line.append(10)
    do { try out.write(contentsOf: line) } catch { exit(0) }  // reader left
}
@Sendable func fail(_ message: String) -> Never {
    say(["type": "error", "message": message])
    exit(1)
}

final class Ear {
    let engine = AVAudioEngine()
    let request = SFSpeechAudioBufferRecognitionRequest()
    var task: SFSpeechRecognitionTask?
    var words = ""
    var now: Float = -80
    var peak: Float = -80
    var startedAt = Date()
    var lastWordAt = Date()
    var isEnding = false

    func start(_ recognizer: SFSpeechRecognizer) {
        request.shouldReportPartialResults = true
        request.requiresOnDeviceRecognition = recognizer.supportsOnDeviceRecognition
        request.contextualStrings = ["swarm it", "zerg it"]
        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        guard format.sampleRate > 0, format.channelCount > 0 else { fail("No microphone found.") }
        input.installTap(onBus: 0, bufferSize: 2048, format: format) { [self] buffer, _ in
            request.append(buffer)
            guard let samples = buffer.floatChannelData?[0], buffer.frameLength > 0 else { return }
            var sum: Float = 0
            for i in 0..<Int(buffer.frameLength) { sum += samples[i] * samples[i] }
            let db = 10 * log10(max(sum / Float(buffer.frameLength), 1e-8))
            DispatchQueue.main.async { [self] in
                now = max(db, now - 3)  // quick to rise, slower to fall
                peak = max(peak, db)
            }
        }
        engine.prepare()
        do { try engine.start() } catch { fail("The microphone would not start: \(error.localizedDescription)") }
        startedAt = Date()
        task = recognizer.recognitionTask(with: request) { [self] result, error in
            DispatchQueue.main.async { [self] in
                if let text = result?.bestTranscription.formattedString, !text.isEmpty, text != words {
                    words = text
                    lastWordAt = Date()
                }
                if result?.isFinal == true { finish() }
                if let error {
                    if words.isEmpty && !isEnding { fail("Speech recognition failed: \(error.localizedDescription)") }
                    finish()
                }
            }
        }
        Timer.scheduledTimer(withTimeInterval: 0.12, repeats: true) { [self] _ in step() }
    }

    func step() {
        guard !isEnding else { return }
        say(["type": "level", "db": Double(now), "text": words])
        let waited = Date().timeIntervalSince(startedAt)
        let quiet = Date().timeIntervalSince(lastWordAt)
        if (!words.isEmpty && quiet > 1.6) || (words.isEmpty && waited > 10) || waited > 30 {
            isEnding = true
            engine.stop()
            engine.inputNode.removeTap(onBus: 0)
            request.endAudio()
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [self] in finish() }
        }
    }

    func finish() -> Never {
        say(["type": "final", "db": Double(peak), "text": words])
        exit(0)
    }
}

signal(SIGPIPE, SIG_IGN)
let ear = Ear()
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
say(["type": "status", "message": "Allow the mic if macOS asks..."])
AVCaptureDevice.requestAccess(for: .audio) { isAllowed in
    guard isAllowed else { fail("Mic is off for Swarm Mic: System Settings > Privacy & Security > Microphone.") }
    SFSpeechRecognizer.requestAuthorization { status in
        DispatchQueue.main.async {
            guard status == .authorized else { fail("Speech is off for Swarm Mic: System Settings > Privacy & Security > Speech Recognition.") }
            guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: args[2])), recognizer.isAvailable else {
                fail("Speech recognition is not available for \(args[2]).")
            }
            ear.start(recognizer)
        }
    }
}
app.run()
