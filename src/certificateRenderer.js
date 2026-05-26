import QRCode from 'qrcode'
import jsPDF from 'jspdf'

/** Har bir alohida fayl (PDF yoki PNG) uchun hajm chegaramasi */
export const MAX_EXPORT_FILE_BYTES = 2 * 1024 * 1024

/** Birinchi urinish: eng uzun tomon shu pikseldan oshmasin (sifat). 2 MB dan oshsa avtomatik kichraytiriladi. */
export const EXPORT_MAX_INITIAL_LONG_EDGE_PX = 2800

/** PDF ichidagi JPEG: birinchi urinish sifati */
export const PDF_JPEG_QUALITY_START = 0.92

const PNG_MIN_LONG_EDGE_PX = 720
const PDF_MIN_LONG_EDGE_PX = 900
const PDF_MIN_JPEG_QUALITY = 0.68

/** Excel ustun sarlavhalaridagi apostrof / bo'sh joy farqlarini yumshatish */
export function normalizeHeaderKey(k) {
  return String(k ?? '')
    .replace(/\u2019|\u2018|\u02bc|`/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

/**
 * Bir nechta nom bilan ustun qiymatini topish (til / variantlar uchun).
 * @param {Record<string, unknown>} row sheet_to_json qatori yoki qo'lda yozilgan object
 */
export function getField(row, ...aliases) {
  if (!row || typeof row !== 'object') return ''
  const byNorm = {}
  for (const key of Object.keys(row)) {
    byNorm[normalizeHeaderKey(key)] = row[key]
  }
  for (const a of aliases) {
    const v = byNorm[normalizeHeaderKey(a)]
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      return String(v).trim()
    }
  }
  return ''
}

function loadImageFromDataURL(dataURL) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('QR rasmni yuklashda xatolik'))
    img.src = dataURL
  })
}

/**
 * Eng uzun tomon `maxLongEdgePx` dan oshsa miqyoslaydi.
 */
export function scaleCanvasForExport(canvas, maxLongEdgePx) {
  const w = canvas.width
  const h = canvas.height
  const longEdge = Math.max(w, h)
  if (!longEdge || longEdge <= maxLongEdgePx) {
    return canvas
  }
  const scale = maxLongEdgePx / longEdge
  const nw = Math.max(1, Math.round(w * scale))
  const nh = Math.max(1, Math.round(h * scale))
  const out = document.createElement('canvas')
  out.width = nw
  out.height = nh
  const ctx = out.getContext('2d')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(canvas, 0, 0, nw, nh)
  return out
}

export function canvasToJpegDataUrl(canvas, quality = PDF_JPEG_QUALITY_START) {
  return canvas.toDataURL('image/jpeg', quality)
}

/**
 * PDF: avvalo yuqori sifat, `maxBytes` dan oshsa JPEG sifati va miqyosni bosqichma-bosqich pasaytiradi.
 */
export async function encodePdfBlobWithinLimit(
  sourceCanvas,
  maxBytes = MAX_EXPORT_FILE_BYTES
) {
  const naturalLong = Math.max(sourceCanvas.width, sourceCanvas.height, 1)
  let longEdge = Math.min(naturalLong, EXPORT_MAX_INITIAL_LONG_EDGE_PX)
  let quality = PDF_JPEG_QUALITY_START
  let lastBlob = null

  for (let step = 0; step < 24; step++) {
    const scaled = scaleCanvasForExport(sourceCanvas, longEdge)
    const bw = scaled.width
    const bh = scaled.height
    const imgData = canvasToJpegDataUrl(scaled, quality)
    const pdf = new jsPDF({
      orientation: bw > bh ? 'landscape' : 'portrait',
      unit: 'px',
      format: [bw, bh],
      compress: true,
    })
    pdf.addImage(imgData, 'JPEG', 0, 0, bw, bh)
    const blob = pdf.output('blob')
    lastBlob = blob
    if (blob.size <= maxBytes) return blob

    if (step % 2 === 0) {
      quality = Math.max(PDF_MIN_JPEG_QUALITY, Math.round((quality - 0.03) * 1000) / 1000)
    } else {
      longEdge = Math.max(PDF_MIN_LONG_EDGE_PX, Math.round(longEdge * 0.92))
    }
  }
  return lastBlob
}

/**
 * PNG (lossless): 2 MB dan oshsa faqat miqyos kamayadi — ko‘pincha PDF dan katta „narxi“ bor.
 */
export async function encodePngBlobWithinLimit(
  sourceCanvas,
  maxBytes = MAX_EXPORT_FILE_BYTES
) {
  const naturalLong = Math.max(sourceCanvas.width, sourceCanvas.height, 1)
  let longEdge = Math.min(naturalLong, EXPORT_MAX_INITIAL_LONG_EDGE_PX)
  let lastBlob = null

  for (let step = 0; step < 30; step++) {
    const scaled = scaleCanvasForExport(sourceCanvas, longEdge)
    const blob = await canvasToPngBlob(scaled)
    lastBlob = blob
    if (blob.size <= maxBytes) return blob
    longEdge = Math.max(PNG_MIN_LONG_EDGE_PX, Math.round(longEdge * 0.9))
  }
  return lastBlob
}

/** PNG blob (yuklash uchun) */
export function canvasToPngBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(new Error('PNG yarata olmadim'))
      },
      'image/png'
    )
  })
}

export function sanitizeFileName(raw) {
  return String(raw || 'tahrir')
    .replace(/[/\\?%*:|"<>]/g, '-')
    .trim()
    .slice(0, 200) || 'tahrir'
}

/**
 * @param {HTMLImageElement} imgElement
 * @param {Record<string, unknown>} data — Excel qatori yoki { Texnikum, FIO, Nomer, Url, ... }
 * @returns {Promise<HTMLCanvasElement>}
 */
export async function renderCertificateToCanvas(imgElement, data) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')

  canvas.width = imgElement.naturalWidth
  canvas.height = imgElement.naturalHeight

  ctx.drawImage(imgElement, 0, 0, canvas.width, canvas.height)

  const mmToPixelX = canvas.width / 297
  const mmToPixelY = canvas.height / 210
  const avgMm = (mmToPixelX + mmToPixelY) / 2

  const centerX = canvas.width / 2

  let nomer = getField(data, 'Nomer', 'nomer')
  const tartibFallback = data['Tartib raqami']
  if (
    !nomer &&
    tartibFallback !== undefined &&
    tartibFallback !== null &&
    String(tartibFallback).trim() !== ''
  ) {
    const tail = String(tartibFallback).replace(/\D/g, '').slice(-6).padStart(6, '0')
    nomer = `KM-${tail}`
  }

  const nomerLeftFromPageLeftMm = 237
  const nomerBaselineMm = 76
  if (nomer) {
    const label = nomer
    ctx.font = `${Math.round(6.5 * mmToPixelY)}px 'Agency FB', Arial, sans-serif`
    ctx.fillStyle = '#004174'
    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = 'left'
    ctx.fillText(label, nomerLeftFromPageLeftMm * mmToPixelX, nomerBaselineMm * mmToPixelY)
    ctx.textAlign = 'start'
  }

  const texnikum = getField(
    data,
    'Texnikum',
    'texnikum',
    'Ta\'lim muassasasi nomi',
    `Ta'lim muassasasi nomi`,
    'Talim muassasasi nomi',
    `Ta'lim muassasi nomi`
  )
  if (texnikum) {
    const texBaselineMm = 108
    ctx.font = `italic ${Math.round(6 * mmToPixelY)}px Arial, sans-serif`
    ctx.fillStyle = '#004174'
    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = 'center'
    ctx.fillText(texnikum, centerX, texBaselineMm * mmToPixelY)
  }

  const fio = getField(data, 'FIO', 'fio', 'ФИО', 'Familiya ism sharif')
  if (fio) {
    const fioBaselineMm = 126
    ctx.font = `italic bold 100px 'Snell Roundhand', cursive, sans-serif`
    ctx.fillStyle = '#004174'
    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = 'center'
    ctx.fillText(fio, centerX, fioBaselineMm * mmToPixelY)
  }

  const urlStr = getField(data, 'Url', 'URL', 'url', 'Link', 'Havola')
  if (urlStr && (/^https?:\/\//i.test(urlStr) || /^www\./i.test(urlStr))) {
    try {
      const href = /^https?:\/\//i.test(urlStr) ? urlStr : `https://${urlStr}`
      const qrSizePx = Math.round(27 * avgMm)
      const qrMarginBottomMm = 18

      const dataUrl = await QRCode.toDataURL(href, {
        margin: 1,
        width: qrSizePx,
        color: { dark: '#000000FF', light: '#FFFFFFFF' },
      })
      const qrImg = await loadImageFromDataURL(dataUrl)

      const qrX = Math.round(centerX - qrSizePx / 2)
      const qrY = Math.round(canvas.height - qrMarginBottomMm * mmToPixelY - qrSizePx)
      ctx.drawImage(qrImg, qrX, qrY, qrSizePx, qrSizePx)
    } catch {
      console.error('QR yaratilmadi')
    }
  }

  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'start'

  return canvas
}
