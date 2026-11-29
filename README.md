# Lootjes

Iedereen heeft twee namen getrokken. Iedereen vult in welke namen hij nog weet:
twee, één of geen. Zodra alle negen zich gemeld hebben, vult de app de vergeten
lootjes aan uit wat er over is. Daarbij trekt niemand zichzelf, krijgt niemand twee
keer dezelfde naam, en wordt iedereen precies twee keer getrokken. Iedereen kiest
een pincode, zodat alleen hij zijn eigen lootjes ziet.

## Railway
- Nieuw project vanuit deze repo (geen Root Directory nodig)
- **Volume** toevoegen, mount path `/data`
- Variabelen:
  - `DATA_DIR=/data` (anders ben je de invoer kwijt bij een herstart)
  - `ADMIN_CODE=<iets geheims>` → beheer via `/admin?code=...` (iemand resetten)
  - optioneel `LOOTJES_NAMES=Jelle,Rosa,...` (standaard staan de negen namen erin)
