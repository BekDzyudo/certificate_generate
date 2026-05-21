import { useState, useRef } from 'react'
import * as XLSX from 'xlsx'
import jsPDF from 'jspdf'
import JSZip from 'jszip'
import { saveAs } from 'file-saver'
import QRCode from 'qrcode'
import './App.css'

/** Excel ustun sarlavhalaridagi apostrof / bo'sh joy farqlarini yumshatish */
function normalizeHeaderKey(k) {
  return String(k ?? '')
    .replace(/\u2019|\u2018|\u02bc|`/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

/**
 * Bir nechta nom bilan ustun qiymatini topish (til / variantlar uchun).
 * @param {Record<string, unknown>} row sheet_to_json qatori
 * @param {string[]} aliases qidiriladigan sarlavha nomlari
 */
function getField(row, ...aliases) {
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

/** PNG blob (ZIP uchun) */
function canvasToPngBlob(canvas) {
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

function App() {
  const [templateImage, setTemplateImage] = useState(null)
  const [excelData, setExcelData] = useState([])
  const [isGenerating, setIsGenerating] = useState(false)
  const [progress, setProgress] = useState(0)
  const [outputFormat, setOutputFormat] = useState('pdf')
  const canvasRef = useRef(null)

  // Sertifikat template ni yuklash
  const handleTemplateUpload = (e) => {
    const file = e.target.files[0]
    if (file) {
      const reader = new FileReader()
      reader.onload = (event) => {
        setTemplateImage(event.target.result)
      }
      reader.readAsDataURL(file)
    }
  }

  // Excel faylni yuklash va o'qish
  const handleExcelUpload = (e) => {
    const file = e.target.files[0]
    if (file) {
      const reader = new FileReader()
      reader.onload = (event) => {
        const data = new Uint8Array(event.target.result)
        const workbook = XLSX.read(data, { type: 'array' })
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]]
        const jsonData = XLSX.utils.sheet_to_json(firstSheet)
        setExcelData(jsonData)
        
        // DEBUG: Excel ma'lumotlarini consolega chiqaramiz
        if (jsonData.length > 0) {
          console.log('✅ Excel yuklandi!')
          console.log('📊 Jami qatorlar:', jsonData.length)
          console.log('📝 Ustun nomlari:', Object.keys(jsonData[0]))
          console.log('🔍 Birinchi qator:', jsonData[0])
          console.log('---')
        }
      }
      reader.readAsArrayBuffer(file)
    }
  }

  /**
   * Bitta sertifikatni chizish.
   * Joylashuv (A4 landscape 297×210 mm deb oladi): № Nomer «SERTIFIKAT» qatori bo'yicha o'ng tomonda;
   * texnikum subtitilda pastida markazda; F.I.Sh. asosiy chiziqda markazda; QR matndan keyin pastki markazda.
   */
  const generateSingleCertificate = async (data, imgElement) => {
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

    // № Nomer: shablondagi «№ ___» chizig‘i bilan — pastroqda, chiziq boshidan boshlanadi (o‘ngga surilmasin)
    // Shablondagi o‘ng tomondagi «№ ___» chizig‘i (SERTIFIKAT «T» harfiga tegmasin)
    const nomerLeftFromPageLeftMm = 237
    const nomerBaselineMm = 76
    if (nomer) {
      let label = nomer
      ctx.font = `${Math.round(6.5 * mmToPixelY)}px 'Agency FB', Arial, sans-serif`
      ctx.fillStyle = '#004174'
      ctx.textBaseline = 'alphabetic'
      ctx.textAlign = 'left'
      ctx.fillText(label, nomerLeftFromPageLeftMm * mmToPixelX, nomerBaselineMm * mmToPixelY)
      ctx.textAlign = 'start'
      console.log('Nomer:', label)
    }

    // Texnikum: subtitr ostida — markaz, kichikroq italic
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
      console.log('Texnikum:', texnikum)
    } else {
      console.warn('Texnikum topilmadi.')
    }

    // F.I.Sh.: o‘rta chiziqda — markaz, qalamcha shrift
    const fio = getField(data, 'FIO', 'fio', 'ФИО', 'Familiya ism sharif')
    if (fio) {
      const fioBaselineMm = 126
      ctx.font = `italic bold 100px 'Snell Roundhand', cursive, sans-serif`
      ctx.fillStyle = '#004174'
      ctx.textBaseline = 'alphabetic'
      ctx.textAlign = 'center'
      ctx.fillText(fio, centerX, fioBaselineMm * mmToPixelY)
      console.log('FIO:', fio)
    }

    // QR: asosiy matn ostida — pastki markaz (URL ustunidan)
    const urlStr = getField(data, 'Url', 'URL', 'url', 'Link', 'Havola')
    if (
      urlStr &&
      (/^https?:\/\//i.test(urlStr) || /^www\./i.test(urlStr))
    ) {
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
        const qrY = Math.round(
          canvas.height - qrMarginBottomMm * mmToPixelY - qrSizePx
        )
        ctx.drawImage(qrImg, qrX, qrY, qrSizePx, qrSizePx)
      } catch (err) {
        console.error('QR yaratilmadi:', err)
      }
    }

    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = 'start'

    return canvas
  }

  // Barcha sertifikatlarni yaratish va ZIP ga qo'shish
  const generateAllCertificates = async () => {
    if (!templateImage || excelData.length === 0) {
      alert('Iltimos, sertifikat namunasi va Excel faylni yuklang!')
      return
    }

    setIsGenerating(true)
    setProgress(0)

    const img = new Image()
    img.src = templateImage
    
    img.onload = async () => {
      const zip = new JSZip()
      const total = excelData.length

      for (let i = 0; i < excelData.length; i++) {
        const data = excelData[i]
        const canvas = await generateSingleCertificate(data, img)

        const fioForFile = (getField(data, 'FIO', 'fio') || `${i + 1}`).replace(
          /[/\\?%*:|"<>]/g,
          '-'
        )
        const baseName = `sertifikat_${fioForFile}`

        if (outputFormat === 'pdf' || outputFormat === 'both') {
          const imgData = canvas.toDataURL('image/png')
          const pdf = new jsPDF({
            orientation: canvas.width > canvas.height ? 'landscape' : 'portrait',
            unit: 'px',
            format: [canvas.width, canvas.height],
          })
          pdf.addImage(imgData, 'PNG', 0, 0, canvas.width, canvas.height)
          zip.file(`${baseName}.pdf`, pdf.output('blob'))
        }

        if (outputFormat === 'png' || outputFormat === 'both') {
          const pngBlob = await canvasToPngBlob(canvas)
          zip.file(`${baseName}.png`, pngBlob)
        }

        setProgress(Math.round(((i + 1) / total) * 100))
      }

      // ZIP faylni yuklab olish
      const zipBlob = await zip.generateAsync({ type: 'blob' })
      saveAs(zipBlob, 'sertifikatlar.zip')
      
      setIsGenerating(false)
      setProgress(0)
      alert('Barcha sertifikatlar muvaffaqiyatli yaratildi!')
    }
  }

  return (
    <div className="container">
      <h1>Sertifikat Generator</h1>
      
      <div className="upload-section">
        <div className="upload-box">
          <h3>1. Sertifikat namunasini yuklang</h3>
          <input 
            type="file" 
            accept="image/*,application/pdf"
            onChange={handleTemplateUpload}
            id="template-upload"
          />
          <label htmlFor="template-upload" className="upload-btn">
            Namunani tanlash
          </label>
          {templateImage && <p className="success">✓ Namuna yuklandi</p>}
        </div>

        <div className="upload-box">
          <h3>2. Excel faylni yuklang</h3>
          <input 
            type="file" 
            accept=".xlsx,.xls"
            onChange={handleExcelUpload}
            id="excel-upload"
          />
          <label htmlFor="excel-upload" className="upload-btn">
            Excel faylni tanlash
          </label>
          {excelData.length > 0 && (
            <p className="success">✓ {excelData.length} ta yozuv topildi</p>
          )}
        </div>
      </div>

      {templateImage && (
        <div className="preview-section">
          <h3>Namuna ko'rinishi:</h3>
          <img src={templateImage} alt="Template" className="preview-img" />
        </div>
      )}

      <div className="format-section upload-box">
        <h3>3. Chiqish formati</h3>
        <p className="format-hint">ZIP ichida bir yoki ikki xil kengaytma bo‘lishi mumkin.</p>
        <div className="format-options" role="radiogroup" aria-label="Chiqish formati">
          <label className="format-option">
            <input
              type="radio"
              name="output-format"
              value="pdf"
              checked={outputFormat === 'pdf'}
              onChange={() => setOutputFormat('pdf')}
            />
            <span>Faqat PDF</span>
          </label>
          <label className="format-option">
            <input
              type="radio"
              name="output-format"
              value="png"
              checked={outputFormat === 'png'}
              onChange={() => setOutputFormat('png')}
            />
            <span>Faqat PNG</span>
          </label>
          <label className="format-option">
            <input
              type="radio"
              name="output-format"
              value="both"
              checked={outputFormat === 'both'}
              onChange={() => setOutputFormat('both')}
            />
            <span>PDF va PNG (har ikkalasi)</span>
          </label>
        </div>
      </div>

      <button 
        onClick={generateAllCertificates}
        disabled={!templateImage || excelData.length === 0 || isGenerating}
        className="generate-btn"
      >
        {isGenerating ? `Yaratilmoqda... ${progress}%` : 'Sertifikatlarni yaratish'}
      </button>

      {isGenerating && (
        <div className="progress-bar">
          <div className="progress-fill" style={{ width: `${progress}%` }}></div>
        </div>
      )}

      <canvas ref={canvasRef} style={{ display: 'none' }}></canvas>
    </div>
  )
}

export default App
