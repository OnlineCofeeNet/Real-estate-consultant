import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import toast from 'react-hot-toast';

export interface PdfExportOptions {
  fileName?: string;
  paperSize?: 'a4' | 'a5' | '80mm';
  orientation?: 'portrait' | 'landscape';
}

/**
 * Exports a DOM element directly to a downloadable PDF document
 * with crisp Persian typography and high-resolution canvas rendering.
 */
export const exportElementToPdf = async (
  element: HTMLElement | null,
  options: PdfExportOptions = {}
): Promise<boolean> => {
  if (!element) {
    toast.error('خطا: المان جهت صدور فایل PDF یافت نشد.');
    return false;
  }

  const {
    fileName = 'سند_رسمی_املاک.pdf',
    paperSize = 'a4',
    orientation = 'portrait'
  } = options;

  const toastId = toast.loading('در حال تولید فایل باکیفیت PDF...');

  try {
    // Generate high-resolution canvas from DOM element
    const canvas = await html2canvas(element, {
      scale: 2.2, // Retina quality
      useCORS: true,
      allowTaint: true,
      backgroundColor: '#ffffff',
      logging: false,
      windowWidth: element.scrollWidth,
      windowHeight: element.scrollHeight
    });

    const imgData = canvas.toDataURL('image/jpeg', 0.98);

    // Determine dimensions in mm
    let pdfWidth = 210;
    let pdfHeight = 297;
    let format: string | [number, number] = 'a4';

    if (paperSize === 'a5') {
      pdfWidth = 148;
      pdfHeight = 210;
      format = 'a5';
    } else if (paperSize === '80mm') {
      pdfWidth = 80;
      // Dynamic height according to content ratio
      pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      format = [pdfWidth, pdfHeight];
    }

    const pdf = new jsPDF({
      orientation: orientation,
      unit: 'mm',
      format: format
    });

    const imgWidth = pdfWidth;
    const imgHeight = (canvas.height * imgWidth) / canvas.width;

    // Handle single-page or multi-page rendering
    if (imgHeight <= pdfHeight || paperSize === '80mm') {
      pdf.addImage(imgData, 'JPEG', 0, 0, imgWidth, imgHeight);
    } else {
      let heightLeft = imgHeight;
      let position = 0;

      pdf.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
      heightLeft -= pdfHeight;

      while (heightLeft > 0) {
        position = heightLeft - imgHeight;
        pdf.addPage();
        pdf.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
        heightLeft -= pdfHeight;
      }
    }

    // Ensure valid .pdf extension
    const cleanFileName = fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`;
    pdf.save(cleanFileName);

    toast.success(`فایل PDF با عنوان «${cleanFileName}» با موفقیت دانلود و ذخیره شد.`, { id: toastId });
    return true;
  } catch (error: any) {
    console.error('PDF generation error:', error);
    toast.error(`خطا در تولید فایل PDF: ${error.message || 'مشکل در تبدیل محتوا'}`, { id: toastId });
    return false;
  }
};
