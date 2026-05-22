import QRCode from 'qrcode'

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
