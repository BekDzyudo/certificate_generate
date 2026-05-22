import { useState } from 'react'
import * as XLSX from 'xlsx'
import jsPDF from 'jspdf'
import JSZip from 'jszip'
import { saveAs } from 'file-saver'
import {
  getField,
  renderCertificateToCanvas,
  canvasToPngBlob,
  sanitizeFileName,
} from '../certificateRenderer'

export default function BulkGenerate() {
  const [templateImage, setTemplateImage] = useState(null)
  const [excelData, setExcelData] = useState([])
  const [isGenerating, setIsGenerating] = useState(false)
  const [progress, setProgress] = useState(0)
  const [outputFormat, setOutputFormat] = useState('pdf')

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

        if (jsonData.length > 0) {
          console.log('✅ Excel yuklandi!')
          console.log('📊 Jami qatorlar:', jsonData.length)
          console.log('📝 Ustun nomlari:', Object.keys(jsonData[0]))
        }
      }
      reader.readAsArrayBuffer(file)
    }
  }

  const generateAllCertificates = async () => {
    if (!templateImage || excelData.length === 0) {
      alert('Iltimos, sertifikat namunasi va Excel faylni yuklang!')
      return
    }

    setIsGenerating(true)
    setProgress(0)

    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.src = templateImage

    img.onload = async () => {
      try {
        const zip = new JSZip()
        const total = excelData.length

        for (let i = 0; i < excelData.length; i++) {
          const data = excelData[i]
          const canvas = await renderCertificateToCanvas(img, data)

          const baseName = sanitizeFileName(
            getField(data, 'FIO', 'fio') || `${i + 1}`
          )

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

        const zipBlob = await zip.generateAsync({ type: 'blob' })
        saveAs(zipBlob, 'sertifikatlar.zip')
        alert('Barcha sertifikatlar muvaffaqiyatli yaratildi!')
      } catch (err) {
        console.error(err)
        alert(`Xatolik: ${err?.message ?? err}`)
      } finally {
        setIsGenerating(false)
        setProgress(0)
      }
    }

    img.onerror = () => {
      setIsGenerating(false)
      setProgress(0)
      alert('Namuna rasmni yuklash muvaffaqiyatsiz. PNG yoki JPG ishlating.')
    }
  }

  return (
    <div className="page">
      <h1>Sertifikat generator — ommaviy</h1>

      <div className="upload-section">
        <div className="upload-box">
          <h3>1. Sertifikat namunasini yuklang</h3>
          <input
            type="file"
            accept="image/*"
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
    </div>
  )
}
