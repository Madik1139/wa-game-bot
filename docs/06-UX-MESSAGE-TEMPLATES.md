# 06 - UX Copywriting & Message Templates

## Prinsip Format Pesan
- Gunakan format bold dan italic WhatsApp (`*teks*`, `_miring_`) secara konsisten agar mudah dipindai di layar ponsel.
- Gunakan indikator warna baku: 🔴 Merah (`red`), 🟡 Kuning (`yellow`), 🟢 Hijau (`green`), 🔵 Biru (`blue`), 🌈 Wild (`wild`).

## Template Pesan Grup (Meja Publik)

### 1. Lobi Dibuka (`.uno`)
```text
🎴 *MEJA UNO DIBUKA!*
Host: @{{hostName}}
Pemain (1/10):
1. {{hostName}}

Ketik *.join* untuk ikut bermain (Min. 2 pemain).
Ketik *.start* jika semua sudah siap.
```

### 2. Giliran Pemain (Setelah `.play` atau `.start`)
*(Dikirim tepat setelah stiker kartu terbaru)*
```text
🎯 *Kartu Aktif:* {{colorEmoji}} *{{cardLabel}}*
🔄 *Arah:* {{directionText}}
👉 *Giliran:* @{{nextPlayerName}} ({{nextPlayerCardCount}} kartu)

_Ketik `.play <warna> <nilai>` atau `.draw` (Batas waktu: 45 detik)_
```

### 3. Peringatan Sisa 1 Kartu
```text
⚠️ @{{playerName}} tinggal memiliki *1 KARTU*!
```

### 4. Kemenangan (`.play` kartu terakhir)
```text
🏆 *PERMAINAN SELESAI!*
Selamat kepada *@{{winnerName}}* sebagai pemenang!

📊 *Sisa Kartu Pemain Lain:*
{{remainingHandsList}}

Ketik *.uno* untuk membuka ronde baru.
```

## Template Pesan DM (Kartu Rahasia)

### Daftar Kartu di Tangan
```text
🃏 *KARTU DI TANGANMU (Grup: {{groupName}})*
Total: *{{cardCount}} kartu*

{{formattedCardList}}

💡 *Cara main di grup:* ketik `.play merah 7` atau `.play wild biru`
```

## Template Pesan AI & Kuota

### Cek Kuota (`.kuota` / `.ai kuota`)
```text
📊 *KUOTA AI HARI INI*
• Request Gemini: *{{used}}/{{limit}}* (sisa ±{{remaining}})
• Jatah chat *.ai*/reply: sisa *{{chatRemaining}}/{{chatLimit}}*
• Reset berikutnya: *15.00 WIB (Selasa, 22 Des)*

_Catatan: angka di atas adalah perkiraan hitungan bot, bukan angka resmi Google._
```

### Pengingat Sisa Kuota ≤10% (sekali per hari)
```text
⚠️ *Kuota AI hampir habis!* Perkiraan sisa request Gemini hari ini tinggal *{{remaining}}/{{limit}}*.
Jika habis, komentar & rekap AI akan dimatikan dulu. Reset pukul *{{resetWib}}*.
Ketik *.kuota* untuk detail.
```

### Cooldown AI (maks. sekali per jendela cooldown)
```text
⏳ Tunggu sebentar… coba tanya AI lagi dalam ±{{detik}} detik.
```

### Reply ke Bot Tanpa Prefix Saat Game Aktif (maks. sekali/pemain/60 detik)
```text
💡 *{{nama}}*, sedang ada game *{{namaGame}}* di chat ini.
Jawaban/perintah game harus diawali prefix, misal `.kata <jawaban>`.
_Reply ke bot tanpa prefix tidak diteruskan ke AI selama game berjalan. Untuk tanya AI, pakai `.ai <pertanyaan>`._
```
