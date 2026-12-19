# CIRCUIT · Panduan pemasangan backend (Code.gs)

Log masuk tanpa kod emel. Kali pertama, pengguna masukkan emel KMB dan College ID (pelajar) atau no. gaji (pensyarah), kemudian terus tetapkan kata laluan sendiri. Selepas itu log masuk dengan emel dan kata laluan itu.

Gunakan akaun unit (`admin@kmb-digital-unit.net`) supaya Sheet dan skrip dimiliki oleh unit.

## 1. Cipta Sheet dan tampal kod
1. Log masuk akaun unit, cipta Google Sheet baharu, namakan **CIRCUIT Data**.
2. **Extensions → Apps Script**. Padam kod lalai dan tampal seluruh `Code.gs`.
3. Simpan (ikon cakera).

## 2. Jalankan setup (sekali sahaja)
1. Pilih fungsi **setup** di menu atas dan tekan **Run**.
2. Tekan **Review permissions**, pilih akaun unit, **Advanced → Go to … (unsafe) → Allow**.
3. Sheet kini ada tab: `Students`, `Lecturers`, `Links`, `Accounts`, `Work`, `Log`.

## 3. Isi senarai pengguna (Yani isi sendiri, jangan hantar kepada Claude)
**Students**: `Email` (@banting.km.edu.my), `Name`, `Group` (A atau B), `CollegeID`.
**Lecturers**: `Email` (@mara.gov.my atau @banting.km.edu.my), `Name`, `StaffNo` (no. gaji).
Tab `Accounts` dan `Work` diurus sistem, jangan sunting.
Format lajur ID sudah teks supaya sifar di depan (contoh `00123`) tidak hilang.
Jangan kongsi Sheet ini dengan pelajar kerana ia mengandungi ID mereka.

**Links** (pilihan): pautan Teams.
- `Group` = A atau B
- `Week` = 0 untuk pautan umum kelas, 1 hingga 15 untuk minggu tertentu
- `Key` = `team`, `classwork`, `slides`, `discussion` atau `task`
- `URL` = mesti bermula `https://`

## 4. Deploy sebagai Web app
1. **Deploy → New deployment → ikon gear → Web app**.
2. **Execute as: Me**. **Who has access: Anyone**.
3. **Deploy**, kemudian salin **Web app URL** (berakhir `/exec`).

## 5. Sambungkan ke app
Dalam `index.html`, tukar nilai `const API='…'` dengan URL baharu. Claude akan buat langkah ini apabila Yani hantar URL itu.

## 6. Uji
1. Buka app, tekan **First time? Activate account**, masukkan emel dan College ID, kemudian pilih kata laluan.
2. Sign out, kemudian log masuk semula dengan kata laluan itu.
3. Pensyarah akan nampak butang **Class dashboard**.

## Keselamatan dan penyelenggaraan
- Akaun yang sudah diaktifkan **tidak boleh diaktifkan semula**, jadi orang lain yang tahu ID tak boleh menimpa kata laluan.
- Risiko: sebelum pemilik aktifkan akaunnya, orang lain yang tahu emel dan ID boleh aktifkan dahulu. Minta semua pengguna aktifkan akaun masing-masing pada hari pertama.
- **Lupa kata laluan atau akaun diaktifkan orang lain**: pilih barisnya dalam `Students` atau `Lecturers`, kemudian menu **CIRCUIT → Reset kata laluan**. Pengguna aktifkan semula, dan kerja tersimpan kekal.
- Lima percubaan salah mengunci emel itu 15 minit.
- **Selepas ubah Code.gs**: **Deploy → Manage deployments → ikon pensil → Version: New version → Deploy**. URL kekal sama.
- Tab **Log** merekod aktiviti aktifkan akaun dan ralat sistem.

Developed by Digitalization in Teaching & Learning Unit
