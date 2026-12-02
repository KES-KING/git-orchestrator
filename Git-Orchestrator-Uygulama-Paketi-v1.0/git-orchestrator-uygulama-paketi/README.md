# Git Orchestrator — Uygulama Paketi

**Belge sürümü:** 1.0  
**Hedef ürün:** Git Orchestrator 1.0.0 kararlı sürüm  
**Tarih:** 3 Aralık 2026

Bu paket, görüşmelerde belirlenen ürün adını, node/edge yıldız amblemini ve tam kararlı sürüme kadar uygulama şartnamesini bir araya getirir.

## Nereden başlamalı?

1. `uygulama-raporu.pdf` ile ürün, mimari, Git iş akışları ve kabul kapılarını okuyun.
2. `docs/gelistirme-kontrol-listesi.md` üzerinden WP-01 teknik doğrulama iş paketini başlatın.
3. `docs/gereksinim-izlenebilirlik.csv` dosyasını görev ve test kayıtlarına bağlayın. UTF-8 BOM kodlaması Türkçe karakterleri korumak içindir; ayırıcı virgüldür.
4. Marka dosyalarını `branding/` dizininden kullanın. SVG ana kaynak, PNG boyutları kullanım çıktısıdır.

## İçerik

| Dosya / dizin | Açıklama |
| --- | --- |
| `uygulama-raporu.pdf` | Sayfalı, içindekiler ve bağlantılar içeren okunabilir rapor |
| `uygulama-raporu.md` | Düzenlenebilir ana rapor; 30 bölüm |
| `uygulama-raporu.html` | Tarayıcıda okunabilir rapor; aynı dizindeki görselleri kullanır |
| `branding/marka-kullanim-kilavuzu.md` | İsim, renk, amblem ve yüzey kullanım kuralları |
| `branding/git-orchestrator-*.svg` | Özgün turuncu, siyah ve beyaz SVG amblemler |
| `branding/git-orchestrator-*-256.png` | Şeffaf 256 × 256 PNG çıktıları |
| `branding/git-orchestrator-*-1024.png` | Şeffaf 1024 × 1024 PNG çıktıları |
| `branding/logo-onizleme.png` | Üç varyantın birlikte görünümü |
| `branding/kucuk-boyut-onizleme.png` | 16/20/24/32/48 piksel değerlendirme sayfası |
| `docs/gelistirme-kontrol-listesi.md` | 12 iş paketi ve kapanış kapıları |
| `docs/gereksinim-izlenebilirlik.csv` | 35 gereksinimin izlenebilirlik tablosu |
| `docs/diyagramlar/mimari.svg` | Düzenlenebilir vektör mimari diyagramı |
| `docs/diyagramlar/mimari.png` | Diyagramın raporda kullanılan görüntüsü |
| `docs/diyagramlar/mimari.mmd` | Aynı mimari ilişkilerin Mermaid kaynağı |
| `MANIFEST.sha256` | Paket dosyalarının SHA-256 özetleri |

HTML ve Markdown içindeki yerel görseller için arşivi tek klasör halinde çıkartın. PDF bağımsız okunabilir. Kaynak doküman bağlantıları internet erişimi gerektirir.

## Kapsam

Çoklu repo yönetimi, dosya/hunk staging, commit/amend, geçmiş grafiği, branch/tag/remote, toplu fetch/push, merge/conflict, interactive rebase, cherry-pick/revert/stash, worktree, temel submodule/LFS, hata teşhisi ve kontrollü kurtarma **kararlı 1.0 kapsamıdır**. PR sağlayıcı panelleri, AI ve bulut/ekip servisleri isteğe bağlı sonraki genişletmelerdir.

Bu teslim bir uygulama şartnamesi ve marka paketidir. Uygulama kaynak kodu veya kurulabilir VSIX içermez. Performans bütçeleri ve test maddeleri geliştirme hedefleridir; tamamlanmış ürün ölçümü değildir. Publisher, lisans ve minimum destek sürümleri ilgili iş paketlerinde kesinleştirilir.
