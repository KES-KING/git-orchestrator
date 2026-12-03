# Değişiklik günlüğü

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
