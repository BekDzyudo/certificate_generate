import { useState } from 'react'
import jsPDF from 'jspdf'
import { saveAs } from 'file-saver'
import {
  renderCertificateToCanvas,
  canvasToPngBlob,
  sanitizeFileName,
} from '../certificateRenderer'

export default function CertificateEdit() {
  const [templateImage, setTemplateImage] = useState(null)
  const [texnikum, setTexnikum] = useState('')
  const [fio, setFio] = useState('')
  const [nomer, setNomer] = useState('')
  const [url, setUrl] = useState('')
  const [outputFormat, setOutputFormat] = useState('pdf')
  const [isWorking, setIsWorking] = useState(false)

  const handleUpload = (e) => {
    const file = e.target.files?.[0]
    if (!file || !/^image\/(jpeg|png|webp|gif)$/i.test(file.type)) {
      alert('Iltimos, PNG yoki JPG (rasm) faylni tanlang.')
      e.target.value = ''
      return
    }
    const reader = new FileReader()
    reader.onload = (ev) => setTemplateImage(ev.target.result)
    reader.readAsDataURL(file)
  }

  const buildDataRow = () => ({
    Texnikum: texnikum.trim(),
    FIO: fio.trim(),
    Nomer: nomer.trim(),
    Url: url.trim(),
  })

  const exportOne = async () => {
    if (!templateImage) {
      alert('Avval shablon (yoki tuzatilgan) sertifikat rasmini yuklang.')
      return
    }

    setIsWorking(true)
    try {
      const img = new Image()
      img.crossOrigin = 'anonymous'

      await new Promise((resolve, reject) => {
        img.onload = resolve
        img.onerror = () => reject(new Error('Rasm yuklanmadi'))
        img.src = templateImage
      })

      const data = buildDataRow()
      const canvas = await renderCertificateToCanvas(img, data)
      const nameBase = sanitizeFileName(fio.trim() || 'tahrir')

      if (outputFormat === 'pdf') {
        const imgData = canvas.toDataURL('image/png')
        const pdf = new jsPDF({
          orientation: canvas.width > canvas.height ? 'landscape' : 'portrait',
          unit: 'px',
          format: [canvas.width, canvas.height],
        })
        pdf.addImage(imgData, 'PNG', 0, 0, canvas.width, canvas.height)
        saveAs(pdf.output('blob'), `${nameBase}.pdf`)
      } else {
        const blob = await canvasToPngBlob(canvas)
        saveAs(blob, `${nameBase}.png`)
      }

      alert('Fayl yuklandi.')
    } catch (err) {
      console.error(err)
      alert(`Xatolik: ${err?.message ?? err}`)
    } finally {
      setIsWorking(false)
    }
  }

  return (
    <div className="page">
      <h1>Tahrir — bitta sertifikat</h1>

      <p className="edit-intro">
        Xato chop etilgan sertifikat o‘rniga <strong>shu shablon (bo‘sh maydonlari bor)</strong>{' '}
        rasmini qo‘ying: avvalgisida qolgan yozuv ustiga yangi yozuv tushishi mumkin. Fayl: PNG yoki
        JPG.
      </p>

      <div className="upload-box edit-upload">
        <h3>Shablon rasm</h3>
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          id="edit-template"
          onChange={handleUpload}
        />
        <label htmlFor="edit-template" className="upload-btn">
          Rasmni tanlash
        </label>
        {templateImage && <p className="success">✓ Rasm yuklandi</p>}
      </div>

      <div className="edit-fields upload-box">
        <h3>Ma’lumotlarni kiriting</h3>
        <div className="field-grid">
          <label className="field">
            <span>Ta‘lim muassasasi / texnikum</span>
            <input
              type="text"
              value={texnikum}
              onChange={(ev) => setTexnikum(ev.target.value)}
              placeholder='Masalan: Xonqa tumani texnikumi'
              autoComplete="off"
            />
          </label>
          <label className="field">
            <span>F.I.Sh.</span>
            <input
              type="text"
              value={fio}
              onChange={(ev) => setFio(ev.target.value)}
              placeholder="Familiya Ism Otasining ismi"
              autoComplete="off"
            />
          </label>
          <label className="field">
            <span>Sertifikat raqami (nomer)</span>
            <input
              type="text"
              value={nomer}
              onChange={(ev) => setNomer(ev.target.value)}
              placeholder="Masalan: AK-001511 yoki № AK-001511"
              autoComplete="off"
            />
          </label>
          <label className="field">
            <span>URL (QR uchun)</span>
            <input
              type="url"
              value={url}
              onChange={(ev) => setUrl(ev.target.value)}
              placeholder="https://..."
              autoComplete="off"
            />
          </label>
        </div>
      </div>

      <div className="format-section upload-box">
        <h3>Chiqish formati</h3>
        <div className="format-options">
          <label className="format-option">
            <input
              type="radio"
              name="edit-out"
              checked={outputFormat === 'pdf'}
              onChange={() => setOutputFormat('pdf')}
            />
            <span>PDF</span>
          </label>
          <label className="format-option">
            <input
              type="radio"
              name="edit-out"
              checked={outputFormat === 'png'}
              onChange={() => setOutputFormat('png')}
            />
            <span>PNG</span>
          </label>
        </div>
      </div>

      {templateImage && (
        <div className="preview-section">
          <h3>Yuklangan namuna:</h3>
          <img src={templateImage} alt="Tahrir shabloni" className="preview-img" />
        </div>
      )}

      <button
        type="button"
        onClick={exportOne}
        disabled={!templateImage || isWorking}
        className="generate-btn"
      >
        {isWorking ? 'Tayyorlanmoqda...' : 'Yuklab chiqarish'}
      </button>
    </div>
  )
}
