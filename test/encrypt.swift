// Writes a password-protected copy of a PDF (user password "secret"). Used by make-fixtures.mjs.
import PDFKit
let a = CommandLine.arguments
let doc = PDFDocument(url: URL(fileURLWithPath: a[1]))!
let ok = doc.write(to: URL(fileURLWithPath: a[2]), withOptions: [.userPasswordOption: "secret", .ownerPasswordOption: "owner-secret"])
print(ok ? "ok" : "failed")
