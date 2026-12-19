# CIRCUIT · Panduan pemasangan backend (Code.gs)

Gunakan akaun Google Workspace unit (`admin@kmb-digital-unit.net`). Kuota hantar emel akaun Workspace ialah sekitar 1,500 sehari, jauh lebih banyak daripada akaun Gmail biasa (sekitar 100 sehari). Kuota rendah ialah sebab biasa kod pengesahan tidak sampai.

## 1. Cipta Sheet dan tampal kod
1. Log masuk akaun unit, cipta Google Sheet baharu, namakan **CIRCUIT Data**.
2. **Extensions → Apps Script**. Padam kod lalai dan tampal seluruh `Code.gs`.
3. Simpan (ikon cakera).

## 2. Jalankan setup (sekali sahaja)
1. Pilih fungsi **setup** di menu atas dan tekan **Run**.
2. Tekan **Review permissions**, pilih akaun unit, **Advanced → Go to … (unsafe) → Allow**. Kebenaran **hantar emel** mesti diberi. Tanpa kebenaran ini kod tidak akan sampai.
3. Sheet kini ada tab: `Students`, `Lecturers`, `Links`, `Accounts`, `Work`, `Log`.

## 3. Isi senarai pengguna (Yani isi sendiri, jangan hantar kepada Claude)
**Students**: `Email` (@banting.km.edu.my), `Name`, `Group` (A atau B), `CollegeID`.
**Lecturers**: `Email` (@mara.gov.my atau @banting.km.edu.my), `Name`, `StaffNo` (no. gaji).
Tab `Accounts` dan `Work` diurus sistem, jangan sunting.
Format lajur ID sudah teks supaya sifar di depan (contoh `00123`) tidak hilang.

**Links** (pilihan): pautan Teams.
- `Group` = A atau B
- `Week` = 0 untuk pautan umum kelas, 1 hingga 15 untuk minggu tertentu
- `Key` = `team`, `classwork`, `slides`, `discussion` atau `task`
- `URL` = mesti bermula `https://`

## 4. Uji emel
Menu **CIRCUIT → Hantar emel ujian** (muncul selepas muat semula Sheet). Semak Inbox dan Junk. Kalau emel masuk Junk di akaun KMB, tandakan **Not junk**, dan minta pentadbir emel KMB benarkan penghantar itu.

## 5. Deploy sebagai Web app
1. **Deploy → New deployment → ikon gear → Web app**.
2. **Execute as: Me**. **Who has access: Anyone**.
3. **Deploy**, kemudian salin **Web app URL** (berakhir `/exec`).

## 6. Sambungkan ke app
Dalam `index.html`, tukar nilai `const API='…'` dengan URL baharu. Claude akan buat langkah ini apabila Yani hantar URL itu.

## 7. Uji
1. Buka app, **First time? Activate account**, masukkan emel dan College ID, dan kod 6 digit akan dihantar.
2. Masukkan kod dan tetapkan kata laluan sendiri.
3. Cuba log masuk semula dengan kata laluan itu. Pensyarah akan nampak butang **Class dashboard**.

## Jika ada masalah
- **Kod tidak sampai**: semak tab **Log** dalam Sheet. Baris `GAGAL hantar emel` menunjukkan sebab sebenar. Semak juga Junk.
- **Lupa kata laluan**: pengguna boleh guna **First time? Activate account** semula, dengan kod emel. Pensyarah juga boleh pilih barisnya dalam `Students` dan tekan **CIRCUIT → Reset kata laluan**. Kerja tersimpan kekal.
- **Selepas ubah Code.gs**: **Deploy → Manage deployments → ikon pensil → Version: New version → Deploy**. URL kekal sama.
- Lima percubaan salah mengunci emel itu 15 minit. Setiap emel boleh minta kod 3 kali sejam.

Developed by Digitalization in Teaching & Learning Unit
