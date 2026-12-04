# Değişiklik günlüğü

## 0.16.0 — 4 Aralık 2026

- Dal seçicisinin solundaki **Commit grafiğini yenile** düğmesi seçili deponun yerel geçmişini ve günlük takvimini yeniden okur. Açık dal, filtre ve commit mesajı taslağı korunur.
- Commit hazırlanırken düğmede **Commit oluşturuluyor…**, push sırasında **Gönderiliyor…** görünür. Fetch, pull ve tüm dosyaları hazırlama işlemleri de kendi düğmelerinden izlenebilir.
- Dosya ve depo satırları, menüler ve açılır bölümler kısa geçişler kullanır. VS Code veya işletim sisteminde azaltılmış hareket etkinse durum metinleri ve sabit simgeler görünür.

## 0.15.0 — 3 Aralık 2026

- Commit grafiği, günlük takvim ve seçilen günün commit listesi açık dalın geçmişini gösterir. Ortak atalar ve merge’ler korunur. Bütün depoyu incelemek için **Grafik işlemleri → Tüm dalları göster** kullanılabilir.
- Dal seçicisindeki **Yeni dal oluştur ve geç…** mevcut commit’ten bir yerel dal açar. Dal satırındaki çöp kutusu silmeden önce dalın adını göstererek onay ister. Birleştirilmemiş commit’ler **Yedekle ve sil** ile kurtarma referansında saklanır.
- **Depolar → … → Depoyu listeden kaldır** seçili çalışma kopyasını bu çalışma alanının listesinden çıkarır. Diskteki dosyalar, Git geçmişi ve taslaklar korunur. Depoyu tekrar göstermek için **Depo ekle** ile klasörünü seçin.

## 0.14.0 — 3 Aralık 2026

- Hazırlama, hazırlıktan çıkarma, commit ve push işlemleri tıkladığınızda başlar. Dosya, index ve uzak hedef kontrolleri arka planda çalışır.
- **Hazırlanmamış değişiklikler → +** tüm sayfalardaki dosyaları hazırlar. Ctrl/⌘ ile tek tek veya Shift ile bir aralık seçebilir, seçimi tek işlemde hazırlayabilir veya hazırlıktan çıkarabilirsiniz.
- **Silinen dosyayı geri getir**, henüz commit edilmemiş bir silmeyi geri alır. Önceden hazırladığınız düzenlemelerde index’teki içerik, hazırlanmış bir silmede son commit’teki içerik kullanılır.
- Bütün değişiklikler commit edildikten sonra ana düğme **Gönder (N)** olur. Sayı hedef dala gönderilecek commit’leri gösterir. Başarılı gönderimde uzak uç doğrulanır ve sayaç güncellenir.
- 0.13.0 kullananlar güncellemeyi GitHub’dan alır. Elle denetlemek için Komut Paleti’nde **Git Orchestrator: GitHub Güncellemelerini Denetle** komutunu çalıştırın.

## 0.13.0 — 3 Aralık 2026

- Takvimden bir gün seçerek o günün tüm dallardaki commit’lerini grafikte inceleyebilirsiniz. Depo satırındaki ↑ ve ↓ işaretleri son fetch’e göre gönderilecek ve alınacak commit’leri listeler.
- Grafikte iki commit’i seçip değişen dosyaları, eklenen ve silinen satırları aynı panelde karşılaştırabilirsiniz. Bir dosyayı seçtiğinizde iki sürümü VS Code’un fark editöründe açılır.
- Bir iş için farklı depoların dallarını kaydedebilirsiniz. İş görünümü açık çalışma kopyasını, yerel değişiklikleri ve izlenen uzak dala göre farkı gösterir. Depo ayrıntılarında açık GitHub PR’ının test ve derleme sonuçları bulunur.
- İlk kurulum için bu sürümdeki **git-orchestrator.vsix** dosyasını indirip VS Code’da **Install from VSIX…** komutunu kullanın. 0.12.0 ve önceki sürümlerden bu ilk geçişi bir kez elle yapın.
- Sonraki kararlı sürümler GitHub Releases üzerinden denetlenir. Eklenti yeni VSIX’in SHA-256 özetini, paket kimliğini ve sürümünü doğrular, kurulumu VS Code’a yaptırır. Komut Paleti’nde **Git Orchestrator: GitHub Güncellemelerini Denetle** kullanılabilir. VSIX’in yanında **SHA256SUMS** ve **build-record.json** bulunur.

## 0.12.0 — 3 Aralık 2026

- Commit grafiğine, projenin ilk ve son commit’i arasındaki günlük sayıları gösteren bir takvim eklendi. Kısa geçmiş tek sırada, daha uzun geçmiş haftalık sütunlarda görünür. Fare, dokunma ve klavyeyle gün ayrıntısına erişilebilir.
- Tüm erişilebilir dallar, etiketler ve HEAD birlikte sayılır. Sığ klon derinleştirildiğinde ve yeni commit geldiğinde tarih aralığı güncellenir.

## 0.11.0 — 3 Aralık 2026

- Commit grafiğinin başlığından yerel ve uzak dallar arasında geçiş yapılabilir. Diğer dalların commit ve merge bağlantıları grafikte kalır.
- Depo satırı açıldığında GitHub sahibini, kullanıcı veya organizasyon türünü ve oluşturulma ile son gönderim tarihlerini gösterir. Yerel geçmişte görülebilen ilk ve son commit için ayrı etiketler kullanılır.
- Hazırlanan değişikliklerden düzenlenebilir commit başlığı üretilebilir. VS Code dil modeli kullanılamadığında Türkçe veya İngilizce yerel bir özet hazırlanır.
- Değişiklikler başlığında Fetch, Pull ve Push, ek işlemler menüsünde açık uzak commit kimliğine bağlı force-with-lease bulunur.
- Hazırlanan, hazırlanmamış ve çatışmalı dosyalar VS Code'un seçili dosya ikonu temasını izler. Tema değişiklikleri açık listeye uygulanır.

## 0.10.0 — 3 Aralık 2026

- Depolar, commit grafiği ve değişiklikler Activity Bar’daki tek bir uyarlanabilir görünümde açılır.
- Commit ayrıntısı, ebeveyn seçimi, merge ile gelen commit’ler ve güncel dal üyelikleri grafiğin içinde gösterilir. Dosya farkı VS Code editöründe açılır.
- Dosya satırından stage/unstage, bağlam menüsünden satır hazırlama ve mesaj alanından klavyeyle commit desteklenir. Önceki worktree taslakları ve repo tercihleri korunur.

## 0.9.0 — 3 Aralık 2026

İlk kurulabilir yerel önizleme. Çoklu depo keşfi, worktree bazlı taslaklar, değişiklik hazırlama, sayfalı geçmiş grafiği, ref ve remote yönetimi, etkileşimli rebase, submodule/LFS işlemleri, korumalı kurtarma ve yerel işlem günlüğü eklendi. Bu önizlemeden önce depoda şartname ve marka paketi bulunuyordu.
