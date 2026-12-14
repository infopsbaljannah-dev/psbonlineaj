import React from 'react';
import { jsPDF } from 'jspdf';
import { Download, Printer, ShieldCheck, Clock, X } from 'lucide-react';
import type { RegistrationRecord } from '../types/psb';
import {
  formatCurrencyIDR,
  getPaymentStatusLabel,
  getRegistrationStatusLabel,
  isOfficialPaidReceipt,
} from '../utils/psbLogic';
import { BrandLogo } from './BrandLogo';

interface PdfReceiptModalProps {
  open: boolean;
  mode: 'receipt' | 'form';
  registration: RegistrationRecord | null;
  onClose: () => void;
}

export function PdfReceiptModal({ open, mode, registration, onClose }: PdfReceiptModalProps) {
  if (!open || !registration) return null;

  const payment = registration.payment;
  const isPaid = isOfficialPaidReceipt(payment?.payment_status);

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = async () => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const left = 18;
    let y = 20;

    let textX = left;
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('logo load failed'));
        img.src = '/assets/aistudio/logo-AJ-rapor_c08ed6e7.png';
      });
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || 200;
      canvas.height = img.naturalHeight || 200;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0);
        const dataUrl = canvas.toDataURL('image/png');
        doc.addImage(dataUrl, 'PNG', left, 12, 14, 14);
        textX = left + 18;
      }
    } catch {
      // Continue cleanly without image if unavailable
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 81, 50);
    doc.text('SEKOLAH IAS AL-JANNAH', textX, y);
    y += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(90, 90, 90);
    doc.text('Sistem Penerimaan Siswa Baru (PSB Online) · Jl. Jambore No. 4, Harjamukti, Cimanggis, Depok', textX, y);
    y += 5;
    doc.setDrawColor(15, 81, 50);
    doc.setLineWidth(0.6);
    doc.line(left, y, 192, y);
    y += 10;

    if (mode === 'receipt') {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(20, 20, 20);
      doc.text('NOTA PEMBAYARAN FORMULIR PENDAFTARAN', left, y);
      y += 8;

      // Explicit distinction banner in PDF
      doc.setFillColor(isPaid ? 236 : 254, isPaid ? 253 : 243, isPaid ? 245 : 199);
      doc.rect(left, y, 174, 12, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(isPaid ? 6 : 146, isPaid ? 95 : 64, isPaid ? 70 : 14);
      doc.text(
        isPaid
          ? 'STATUS: LUNAS — PEMBAYARAN TELAH DIVERIFIKASI SEKOLAH'
          : `STATUS: ${getPaymentStatusLabel(payment?.payment_status || 'unpaid').toUpperCase()} — BELUM BERSTATUS LUNAS`,
        left + 4,
        y + 7.5
      );
      y += 18;

      const rows: Array<[string, string]> = [
        ['Nomor Nota', payment?.payment_number || '-'],
        ['Nomor Pendaftaran', registration.registration_number],
        ['Tanggal Transaksi', (payment?.created_at || registration.created_at).slice(0, 10)],
        ['Nama Calon Siswa', registration.student_name],
        [
          'Nama Orang Tua',
          `${registration.parent_profile?.father_name || '-'} / ${registration.parent_profile?.mother_name || '-'}`,
        ],
        ['Unit Pendidikan', registration.unit],
        ['Jenjang Dipilih', registration.education_levels.join(', ')],
        ['Jalur Pendaftaran', registration.registration_path],
        ['Bank Tujuan', payment?.bank_name || 'BSI (Bank Syariah Indonesia)'],
        ['Nomor Rekening', `${payment?.account_number || '7325237621'} a.n. ${payment?.account_holder || 'Yayasan Masdalifah'}`],
      ];

      doc.setFontSize(10);
      for (const [k, v] of rows) {
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(70, 70, 70);
        doc.text(k, left, y);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(20, 20, 20);
        doc.text(`: ${v}`, left + 52, y);
        y += 7;
      }

      y += 4;
      doc.setDrawColor(210, 210, 210);
      doc.line(left, y, 192, y);
      y += 8;

      doc.setFont('helvetica', 'bold');
      doc.text('Rincian Pembayaran Formulir', left, y);
      y += 7;
      doc.setFont('helvetica', 'normal');
      doc.text(`Biaya Formulir ${registration.unit}`, left, y);
      doc.text(formatCurrencyIDR(payment?.base_fee_amount || 0), 192, y, { align: 'right' });
      y += 6;

      if ((payment?.inclusion_fee_amount || 0) > 0) {
        doc.text('Tambahan Layanan Inklusi', left, y);
        doc.text(formatCurrencyIDR(payment?.inclusion_fee_amount || 0), 192, y, { align: 'right' });
        y += 6;
      }

      y += 2;
      doc.setDrawColor(15, 81, 50);
      doc.line(left, y, 192, y);
      y += 7;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.text('Total Pembayaran', left, y);
      doc.text(formatCurrencyIDR(payment?.payment_amount || 0), 192, y, { align: 'right' });
      y += 12;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(80, 80, 80);
      const noteText =
        payment?.admin_notes ||
        (isPaid
          ? 'Bukti transfer telah diverifikasi oleh Panitia Administrasi PSB Sekolah IAS Al-Jannah.'
          : 'Dokumen ini merupakan tanda terima unggah sementara. Nota sah berstatus LUNAS hanya diterbitkan setelah verifikasi administrator.');
      const splitNote = doc.splitTextToSize(`Keterangan: ${noteText}`, 174);
      doc.text(splitNote, left, y);
      y += splitNote.length * 5 + 14;

      doc.text('Petugas Administrasi PSB,', 140, y);
      y += 18;
      doc.setFont('helvetica', 'bold');
      doc.text(
        isPaid ? payment?.verified_by_name || 'Admin PSB IAS Al-Jannah' : '(Menunggu Verifikasi Admin)',
        140,
        y
      );

      doc.save(`Nota-${registration.registration_number}.pdf`);
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(20, 20, 20);
      doc.text('FORMULIR F1 PENDAFTARAN SISWA BARU', left, y);
      y += 9;

      const formRows: Array<[string, string]> = [
        ['Nomor Pendaftaran', registration.registration_number],
        ['Tahun Ajaran', registration.academic_year],
        ['Status Pendaftaran', getRegistrationStatusLabel(registration.registration_status)],
        ['Jalur Pendaftaran', registration.registration_path],
        ['Kontak Prosedur PSB', registration.procedure_contact],
        ['Nama Lengkap Siswa', registration.student_name],
        ['Tempat, Tanggal Lahir', `${registration.birth_place}, ${registration.birth_date}`],
        ['Umur', registration.age_label || `${registration.age} tahun`],
        ['Jenis Kelamin', registration.gender],
        ['Unit / Jenjang', `${registration.unit} — ${registration.education_levels.join(', ')}`],
        ['Alamat Lengkap', registration.student_address],
        ['Berkebutuhan Khusus', registration.special_needs ? `Ya (${registration.special_needs_description})` : 'Tidak'],
        ['Asal Sekolah', registration.previous_school || '-'],
        ['Jumlah Saudara', String(registration.sibling_count)],
        ['Siswa Pindahan', registration.is_transfer ? `Ya (${registration.transfer_previous_school}, ${registration.transfer_last_grade})` : 'Tidak'],
        ['Nama Ayah / Telp', `${registration.parent_profile?.father_name || '-'} (${registration.parent_profile?.father_phone || '-'})`],
        ['Nama Ibu / Telp', `${registration.parent_profile?.mother_name || '-'} (${registration.parent_profile?.mother_phone || '-'})`],
        ['Status Pembayaran', getPaymentStatusLabel(payment?.payment_status || 'unpaid')],
      ];

      doc.setFontSize(9.5);
      for (const [k, v] of formRows) {
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(70, 70, 70);
        doc.text(k, left, y);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(20, 20, 20);
        const lines = doc.splitTextToSize(`: ${v}`, 120);
        doc.text(lines, left + 52, y);
        y += Math.max(6.5, lines.length * 5);
        if (y > 268) {
          doc.addPage();
          y = 20;
        }
      }

      doc.save(`Formulir-${registration.registration_number}.pdf`);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'receipt' ? 'Nota Pembayaran Formulir' : 'Formulir Pendaftaran'}
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 sm:p-6"
    >
      <div className="w-full max-w-3xl rounded-2xl bg-white shadow-2xl dark:bg-[#131F18]">
        {/* Toolbar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 px-6 py-4 dark:border-stone-800">
          <h3 className="text-base font-semibold text-stone-900 dark:text-stone-100">
            {mode === 'receipt'
              ? 'Pratinjau Nota Pembayaran (A4)'
              : 'Pratinjau Formulir F1 Pendaftaran (A4)'}
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-2 rounded-lg border border-stone-300 px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50 dark:border-stone-700 dark:text-stone-200 dark:hover:bg-stone-800"
            >
              <Printer className="h-4 w-4" />
              <span>{mode === 'receipt' ? 'Cetak Nota' : 'Cetak Formulir'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900 dark:bg-emerald-700"
            >
              <Download className="h-4 w-4" />
              <span>Download PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup pratinjau"
              className="rounded-lg p-2 text-stone-400 hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-stone-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable Sheet */}
        <div className="print-only-sheet bg-white p-8 text-stone-900 sm:p-10">
          {/* Letterhead */}
          <div className="flex items-center justify-between border-b-2 border-emerald-900 pb-5">
            <div className="flex items-center gap-3.5">
              <BrandLogo className="h-12 w-12" />
              <div>
                <h2 className="font-serif-display text-xl font-bold tracking-tight text-emerald-950">
                  SEKOLAH IAS AL-JANNAH
                </h2>
                <p className="text-xs text-stone-600">
                  Panitia Penerimaan Siswa Baru (PSB Online) · Tahun Ajaran {registration.academic_year}
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-[11px] font-medium uppercase tracking-wider text-stone-500">
                No. Pendaftaran
              </p>
              <p className="font-mono-tabular text-sm font-bold text-emerald-900">
                {registration.registration_number}
              </p>
            </div>
          </div>

          {mode === 'receipt' ? (
            <div className="mt-6 space-y-6">
              <div className="text-center">
                <h1 className="text-lg font-bold tracking-wide text-stone-900">
                  NOTA PEMBAYARAN FORMULIR PENDAFTARAN
                </h1>
                <p className="mt-0.5 font-mono-tabular text-xs text-stone-500">
                  Nomor Nota: {payment?.payment_number || '-'} · Tanggal:{' '}
                  {(payment?.created_at || registration.created_at).slice(0, 10)}
                </p>
              </div>

              {/* Explicit Verification Banner */}
              <div
                className={`flex items-start gap-3 rounded-xl border p-4 ${
                  isPaid
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                    : 'border-amber-300 bg-amber-50 text-amber-950'
                }`}
              >
                {isPaid ? (
                  <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
                ) : (
                  <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                )}
                <div className="text-xs leading-relaxed">
                  <p className="font-bold">
                    {isPaid
                      ? 'LUNAS — PEMBAYARAN TERVERIFIKASI OLEH SEKOLAH'
                      : `STATUS: ${getPaymentStatusLabel(payment?.payment_status || 'unpaid').toUpperCase()} (BUKAN NOTA LUNAS)`}
                  </p>
                  <p className="mt-0.5">
                    {isPaid
                      ? `Diverifikasi pada ${payment?.verified_at?.slice(0, 10) || '-'} oleh ${payment?.verified_by_name || 'Administrator PSB'}.`
                      : 'Bukti transfer yang diunggah orang tua sedang menunggu pemeriksaan mutasi oleh administrasi sekolah. Nota resmi berstatus LUNAS hanya berlaku setelah verifikasi admin.'}
                  </p>
                </div>
              </div>

              {/* Student & Payment Meta */}
              <div className="grid grid-cols-1 gap-x-8 gap-y-2.5 border-y border-stone-200 py-4 text-sm sm:grid-cols-2">
                <div>
                  <span className="text-xs text-stone-500">Nama Calon Siswa</span>
                  <p className="font-semibold text-stone-900">{registration.student_name}</p>
                </div>
                <div>
                  <span className="text-xs text-stone-500">Nama Orang Tua / Wali</span>
                  <p className="font-semibold text-stone-900">
                    {registration.parent_profile?.father_name} / {registration.parent_profile?.mother_name}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-stone-500">Unit & Jenjang Pendidikan</span>
                  <p className="font-semibold text-stone-900">
                    {registration.unit} · {registration.education_levels.join(', ')}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-stone-500">Jalur Pendaftaran</span>
                  <p className="font-semibold text-stone-900">{registration.registration_path}</p>
                </div>
                <div>
                  <span className="text-xs text-stone-500">Rekening Tujuan</span>
                  <p className="font-mono-tabular font-semibold text-stone-900">
                    {payment?.bank_name} · {payment?.account_number}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-stone-500">Atas Nama Penerima</span>
                  <p className="font-semibold text-stone-900">{payment?.account_holder}</p>
                </div>
              </div>

              {/* Payment Breakdown */}
              <div>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-stone-300 text-left text-xs uppercase tracking-wider text-stone-500">
                      <th className="py-2">Komponen Biaya</th>
                      <th className="py-2 text-right">Nominal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200">
                    <tr>
                      <td className="py-3">
                        Biaya Formulir Pendaftaran ({registration.unit} — {registration.education_levels.join(', ')})
                      </td>
                      <td className="font-mono-tabular py-3 text-right font-medium">
                        {formatCurrencyIDR(payment?.base_fee_amount || 0)}
                      </td>
                    </tr>
                    {(payment?.inclusion_fee_amount || 0) > 0 && (
                      <tr>
                        <td className="py-3">Tambahan Layanan Pendidikan Inklusi</td>
                        <td className="font-mono-tabular py-3 text-right font-medium">
                          {formatCurrencyIDR(payment?.inclusion_fee_amount || 0)}
                        </td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-emerald-900">
                      <td className="py-3.5 text-base font-bold text-stone-900">Total Pembayaran</td>
                      <td className="font-mono-tabular py-3.5 text-right text-base font-bold text-emerald-900">
                        {formatCurrencyIDR(payment?.payment_amount || 0)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <div className="flex flex-col justify-between gap-6 pt-4 text-xs text-stone-600 sm:flex-row">
                <div className="max-w-sm space-y-1">
                  <p className="font-semibold text-stone-800">Keterangan:</p>
                  <p>
                    {payment?.admin_notes ||
                      (isPaid
                        ? 'Pembayaran formulir sah dan telah tercatat pada sistem administrasi PSB Sekolah IAS Al-Jannah.'
                        : 'Simpan nomor nota ini sebagai referensi proses verifikasi bukti transfer.')}
                  </p>
                </div>
                <div className="min-w-[180px] text-center">
                  <p>Petugas Administrasi PSB</p>
                  <div className="my-5 h-10 border-b border-dashed border-stone-300" />
                  <p className="font-semibold text-stone-900">
                    {isPaid
                      ? payment?.verified_by_name || 'Admin PSB IAS Al-Jannah'
                      : 'Menunggu Pengesahan Admin'}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-6 space-y-5 text-sm">
              <div className="text-center">
                <h1 className="text-lg font-bold tracking-wide text-stone-900">
                  FORMULIR F1 PENDAFTARAN PESERTA DIDIK BARU
                </h1>
                <p className="mt-0.5 text-xs text-stone-500">
                  Tanggal Daftar: {registration.created_at.slice(0, 10)} · Status:{' '}
                  {getRegistrationStatusLabel(registration.registration_status)}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 border-y border-stone-200 py-4 sm:grid-cols-2">
                <div>
                  <span className="text-xs text-stone-500">Nama Lengkap Calon Siswa</span>
                  <p className="font-semibold">{registration.student_name}</p>
                </div>
                <div>
                  <span className="text-xs text-stone-500">Tempat, Tanggal Lahir</span>
                  <p className="font-semibold">
                    {registration.birth_place}, {registration.birth_date} ({registration.age_label})
                  </p>
                </div>
                <div>
                  <span className="text-xs text-stone-500">Jenis Kelamin</span>
                  <p className="font-semibold">{registration.gender}</p>
                </div>
                <div>
                  <span className="text-xs text-stone-500">Unit & Jenjang Pendidikan</span>
                  <p className="font-semibold">
                    {registration.unit} · {registration.education_levels.join(', ')}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-stone-500">Jalur Pendaftaran</span>
                  <p className="font-semibold">{registration.registration_path}</p>
                </div>
                <div>
                  <span className="text-xs text-stone-500">Kontak Prosedur PSB</span>
                  <p className="font-semibold">{registration.procedure_contact}</p>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-xs text-stone-500">Alamat Lengkap</span>
                  <p className="font-semibold">{registration.student_address}</p>
                </div>
                <div>
                  <span className="text-xs text-stone-500">Berkebutuhan Khusus</span>
                  <p className="font-semibold">
                    {registration.special_needs
                      ? `Ya — ${registration.special_needs_description}`
                      : 'Tidak'}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-stone-500">Asal Sekolah / Saudara</span>
                  <p className="font-semibold">
                    {registration.previous_school || '-'} · {registration.sibling_count} saudara
                  </p>
                </div>
                {registration.is_transfer && (
                  <div className="sm:col-span-2">
                    <span className="text-xs text-stone-500">Informasi Siswa Pindahan</span>
                    <p className="font-semibold">
                      Asal: {registration.transfer_previous_school} · Kelas Terakhir:{' '}
                      {registration.transfer_last_grade} · Alasan: {registration.transfer_reason}
                    </p>
                  </div>
                )}
                <div>
                  <span className="text-xs text-stone-500">Data Ayah</span>
                  <p className="font-semibold">
                    {registration.parent_profile?.father_name} ({registration.parent_profile?.father_phone})
                  </p>
                </div>
                <div>
                  <span className="text-xs text-stone-500">Data Ibu</span>
                  <p className="font-semibold">
                    {registration.parent_profile?.mother_name} ({registration.parent_profile?.mother_phone})
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
