import { useEffect, useRef, useState } from 'react'

type DetectorResult = { rawValue?: string }
type Detector = { detect: (source: HTMLVideoElement) => Promise<DetectorResult[]> }
type DetectorCtor = new (options?: { formats?: string[] }) => Detector

export function IceScan({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const onCodeRef = useRef(onCode)
  const [message, setMessage] = useState('Point the camera at a barcode.')
  const [manual, setManual] = useState('')
  const [facing, setFacing] = useState<'environment' | 'user'>('environment')

  useEffect(() => {
    onCodeRef.current = onCode
  }, [onCode])

  useEffect(() => {
    let stopped = false
    let stream: MediaStream | null = null
    let timer = 0
    const DetectorCtor = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMessage('This browser has no camera. Type the barcode, or use a Bluetooth scanner in the search box.')
        return
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing } })
        if (stopped || !videoRef.current) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        videoRef.current.srcObject = stream
        await videoRef.current.play()
        if (!DetectorCtor) {
          setMessage('This browser cannot read barcodes from the camera. Type the code below. A scanner can still type into search.')
          return
        }
        const detector = new DetectorCtor({ formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'qr_code', 'upc_a', 'upc_e'] })
        const tick = async () => {
          if (stopped || !videoRef.current) return
          try {
            const codes = await detector.detect(videoRef.current)
            const value = codes[0]?.rawValue?.trim()
            if (value) {
              onCodeRef.current(value)
              return
            }
          } catch {
            setMessage('The camera is on, but this frame could not be read.')
          }
          timer = window.setTimeout(() => void tick(), 280)
        }
        timer = window.setTimeout(() => void tick(), 280)
      } catch {
        setMessage('Allow the camera, or type the barcode below.')
      }
    }

    void start()
    return () => {
      stopped = true
      window.clearTimeout(timer)
      stream?.getTracks().forEach((track) => track.stop())
      if (videoRef.current) videoRef.current.srcObject = null
    }
  }, [facing])

  return (
    <div className="ice-scan" role="dialog" aria-modal="true" aria-label="Scan a barcode">
      <header>
        <h2>Scan barcode</h2>
        <button type="button" onClick={onClose}>Close</button>
      </header>
      <video ref={videoRef} muted playsInline />
      <p>{message}</p>
      <div className="ice-scan-actions">
        <button type="button" onClick={() => setFacing((current) => (current === 'environment' ? 'user' : 'environment'))}>
          Switch camera
        </button>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          const code = manual.trim()
          if (code) onCode(code)
        }}
      >
        <label>
          Type a barcode
          <input value={manual} inputMode="numeric" autoComplete="off" onChange={(event) => setManual(event.target.value)} />
        </label>
        <button type="submit" className="g-pay">Use code</button>
      </form>
    </div>
  )
}
