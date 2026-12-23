# Gemini's answer to `followup-prompt-gemini-5.md` (23 December 2026)

Saved as `sources-raw/gemini-6-egypt.jsonl`: 50 entries, 49 of them marked verified.

## Downloaded

**Books from the Internet Archive** (`scripts/countries/egypt-r6-books.json`, log `logs/books-gemini6.log`).

Public domain (published before 1931):
- the *Archaeological Survey of Nubia*, Report for 1907–1908, vol. 2 plates (1910);
- Burckhardt, *Travels in Nubia* (1819);
- Edwards, *A Thousand Miles up the Nile* (1888);
- Max Herz's catalogues of the Arab Museum (English editions of 1896 and 1907);
- van Berchem, *Matériaux pour un Corpus Inscriptionum Arabicarum, Égypte* (1894–1903);
- Wiet, *Matériaux pour un CIA, Égypte* t. 2 (1930);
- Beadnell, *An Egyptian Oasis: Kharga* (1909);
- Silva White, *From Sphinx to Oracle: Siwa* (1899);
- *The Egyptian Directory* (1924).

Read and cite only (a modern edition or a later volume):
- *Annales du Service des Antiquités* vols 32–33 (1932–1933);
- al-Udfuwi, *al-Tali' al-Sa'id* (1962–63 edition);
- two editions of al-Jabarti, *Muzhir al-Taqdis*;
- *Qanun-name-i Misr* (ed. Mutawalli).

**Other files** (`scripts/countries/egypt-r6-files.json`):
- Munira al-Mahdiyya, *Aldahre Kata Awsali* (Baidaphon, c. 1914), from Wikimedia Commons, public domain;
- the Lumière film *Les Pyramides* (1897), from Wikimedia Commons, public domain;
- Ball and Beadnell, *Baharia Oasis* (1903), from Project Gutenberg.

**Corpora**, as single compressed archives of each repository in `datasets/corpora/` (kept out of git). A git
checkout is unworkable on the exFAT LaCie: macOS writes `._` files that corrupt git's pack index, and the papyri's
hundreds of thousands of small files take about 28 GB at exFAT's cluster size. Unpack them on an APFS disk.
- Papyri.info `idp.data` (CC BY 3.0). It includes the Arabic Papyrology Database texts.
- the Coptic SCRIPTORIUM corpora (CC BY 4.0 for most documents). Check each document's own licence before reuse.

## Not downloaded

- **The other Nubia reports and bulletins** are on Heidelberg's diglit. Gemini notes that Heidelberg labels them "In Copyright", and the site has a bot check (round 3), so they stay catalogued as `heidelberg-nubia`.
- **Weigall's *Lower Nubia* (1907), Beadnell's *Dakhla* (1901), the 1907 Herz catalogue and van Berchem's series** are also on HathiTrust. That site gives no bulk download. The Herz and van Berchem copies are held from the Internet Archive.
- **Persée's *Comité* fascicles** 32 (1915–1919) and 34 (1925–1926), with the index of fascicles 32–40. Persée's edition is CC BY-NC-SA, so they are link-only (`persee-ccmaa`).
- **Link-only for their licence:**
  - the Princeton Geniza Project;
  - the Arabic Papyrology Database site (its data is used from `idp.data`);
  - OpenITI (NC);
  - the Digital Egyptian Gazette (NC);
  - the Damietta history of 1959;
  - *Rihla fi zaman al-Nuba*;
  - an undated *Tarikh al-Nuba*;
  - the 1972 study of the sijillat (NC-ND);
  - the İSAM article on salnames;
  - Emery and Kirwan (1935, lending only).
- **Held already, so skipped:**
  - the NYPL *Description de l'Égypte* (3,402 plates are held from Commons);
  - the Met's open-access objects (being harvested);
  - the duplicate Wellcome copy of Burckhardt.
- **Rice University's *Three Years in the Libyan Desert* (1913)** is not on the Internet Archive. It is catalogued as a lead.

## Still missing

Gemini found no open copy of any of these:
- the 1927 or 1937 census;
- volume 1 of the 1917 census;
- Creswell's 1919 *Brief Chronology*;
- any provincial history for Sharqiyya, Daqahliyya, Gharbiyya, Minufiyya, Buhayra, Asyut, Qena, Aswan or Rashid;
- the Egyptian salnames.

The ChatGPT round-5 prompt asks for the same gaps.
