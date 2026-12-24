// What each vendor sent back: their quote (Vendor.sample_file), their questionnaire reply, and any attached documents.
export const VENDOR_FILES: Record<string, { questionnaire: string; docs: { file: string; label: string }[] }> = {
  "VND-BENGAL": { questionnaire: "bengal-questionnaire.xlsx", docs: [{ file: "bengal-ink-certificate.pdf", label: "Food-safe ink certificate" }, { file: "bengal-lab-report.pdf", label: "Board lab report" }] },
  "VND-EASTERN": { questionnaire: "eastern-questionnaire.pdf", docs: [{ file: "eastern-ink-certificate.pdf", label: "Food-safe ink certificate" }, { file: "eastern-lab-report.pdf", label: "Board lab report" }] },
  "VND-SURYA": { questionnaire: "surya-questionnaire.docx", docs: [{ file: "surya-ink-certificate.pdf", label: "Food-safe ink certificate" }, { file: "surya-lab-report.pdf", label: "Board lab report" }] },
  "VND-GANESH": { questionnaire: "ganesh-questionnaire-whatsapp.txt", docs: [] },
  "VND-HOOGHLY": { questionnaire: "hooghly-questionnaire-email.txt", docs: [{ file: "hooghly-ink-certificate.pdf", label: "Food-safe ink certificate" }, { file: "hooghly-lab-report.pdf", label: "Board lab report" }] },
};
export const fileUrl = (f: string) => `/sample-quotes/${f}`;
