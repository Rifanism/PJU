"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, RefreshCw } from "lucide-react";
import {
  compressCanvasToMax300KB,
  compressImageFileToMax300KB,
} from "@/lib/media/compress";
import { Button } from "@/components/ui/primitives";

interface LiveCameraCaptureProps {
  label?: string;
  onCaptured: (blob: Blob, previewDataUrl: string) => void;
  capturedPreview?: string | null;
  capturedSizeKb?: number | null;
  variant?: "card" | "embedded";
}

/**
 * Input foto ramah pengguna (mendukung kamera ponsel maupun pilih dari galeri),
 * otomatis dikompresi <= 300 KB di sisi klien sebelum dikirim.
 */
export function LiveCameraCapture({
  label = "Foto bukti lapangan",
  onCaptured,
  capturedPreview,
  capturedSizeKb,
  variant = "card",
}: LiveCameraCaptureProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);

  useEffect(() => {
    return () => {
      stopStream();
    };
  }, []);

  function stopStream() {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraActive(false);
  }

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setCapturing(true);
    try {
      const compressed = await compressImageFileToMax300KB(file);
      const previewUrl = URL.createObjectURL(compressed);
      onCaptured(compressed, previewUrl);
    } catch {
      setErrorMsg("Gagal memproses file gambar");
    } finally {
      setCapturing(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function startCamera() {
    setErrorMsg(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      fileInputRef.current?.click();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);

      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });
    } catch {
      // Fallback mulus ke file/camera picker jika browser memblokir getUserMedia
      fileInputRef.current?.click();
    }
  }

  async function takeSnapshot() {
    if (!videoRef.current) return;
    setCapturing(true);
    try {
      const video = videoRef.current;
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas context tidak tersedia");

      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const compressedBlob = await compressCanvasToMax300KB(canvas);
      const previewUrl = URL.createObjectURL(compressedBlob);
      onCaptured(compressedBlob, previewUrl);
      stopStream();
    } catch {
      setErrorMsg("Gagal mengambil gambar dari kamera");
    } finally {
      setCapturing(false);
    }
  }

  const containerClass =
    variant === "embedded"
      ? "space-y-3"
      : "space-y-3 rounded-xl border border-[#111827]/10 bg-[#f5f7fa] p-4";

  return (
    <div className={containerClass}>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileSelected}
        className="hidden"
      />

      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-[#111827]">{label}</p>
          <p className="text-xs text-[#6b7487]">
            Ambil foto kamera atau pilih dari galeri (auto-kompres ≤ 300 KB)
          </p>
        </div>
        {capturedSizeKb && (
          <span className="font-mono tabular-nums text-xs font-medium text-[#16a34a]">
            {capturedSizeKb} KB
          </span>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-[#dc2626]/20 bg-white p-3 text-xs text-[#dc2626]">
          {errorMsg}
        </div>
      )}

      {cameraActive && (
        <div className="space-y-2">
          <div className="relative overflow-hidden rounded-lg bg-[#07080d] aspect-video">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="h-full w-full object-cover"
            />
          </div>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              className="flex-1"
              onClick={takeSnapshot}
              disabled={capturing}
            >
              <Camera className="h-4 w-4" strokeWidth={1.5} />
              {capturing ? "Mengompresi..." : "Jepret foto"}
            </Button>
            <Button type="button" variant="outline" onClick={stopStream}>
              Batal
            </Button>
          </div>
        </div>
      )}

      {!cameraActive && capturedPreview && (
        <div className="space-y-2">
          <img
            src={capturedPreview}
            alt="Preview foto bukti"
            className="w-full max-h-64 rounded-lg border border-[#111827]/10 object-cover"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            className="w-full"
          >
            <RefreshCw className="h-4 w-4" strokeWidth={1.5} />
            Ganti foto
          </Button>
        </div>
      )}

      {!cameraActive && !capturedPreview && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <Button
            type="button"
            variant="primary"
            disabled={capturing}
            onClick={() => fileInputRef.current?.click()}
          >
            <ImagePlus className="h-4 w-4" strokeWidth={1.5} />
            {capturing ? "Memproses..." : "Pilih foto / kamera"}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={capturing}
            onClick={startCamera}
          >
            <Camera className="h-4 w-4" strokeWidth={1.5} />
            Kamera langsung
          </Button>
        </div>
      )}
    </div>
  );
}
