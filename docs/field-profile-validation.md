# Field profile validation

This comparison records the earlier extraction benchmark. [Decision 0001](adr/0001-open-formulas-and-exercises-in-the-textbook.md) describes the current source navigation design.

Both PDFs were uploaded through Bookshelf in Chrome. The comparison runs General v1 and the matching field profile on the same indexed pages. A citation check looks for the quoted text on its reported PDF page. A source region identifies a crop whose notation can be checked visually.

## Finance

The benchmark is CFA 2027 Level I Schweser Notes Book 1, Module 8.2, PDF pp. 191–193. The [reviewed reference](module-8-2-benchmark.md) describes the expected concepts, equations, and worked calculations.

- Desk selected Finance v1. Both profiles returned eight entries with source evidence in the module. Finance raised expected return, variance, standard deviation, and covariance from 43.3 to 50.7 on the importance scale. Standard deviation gained a citation to the worked context on p. 192.
- Both profiles recovered four stated relationships. On p. 191, standard deviation is the square root of variance, and portfolio variance uses variance and covariance. On p. 192, covariance depends on standard deviation. The cited text matched its PDF page for every extracted entry and relationship in the comparison.
- The formula suggestions located three regions on p. 191 and one on p. 192. They remain unverified until the notation is checked. The specific portfolio-variance entry remains low in the list. The extraction missed the allocation calculation and end-of-period weight question on p. 193.

## Electromagnetism

The reference is [OpenStax University Physics Volume 2, §16.2](https://openstax.org/books/university-physics-volume-2/pages/16-2-plane-electromagnetic-waves), the plane electromagnetic waves section of Chapter 16. The [chapter PDF](https://www.theexpertta.com/book-files/OpenStaxUniversityPhysicsVol2/UP2_Ch16.%20Electromagnetic%20Waves.pdf) uses physical PDF pp. 8–14 for this section, corresponding to printed pp. 706–712. The following reference follows the author’s learning objectives and equation sequence.

| Evidence to recover | Physical PDF page |
| --- | --- |
| In free space the derivation sets charge and current to zero. The electric and magnetic fields are transverse to propagation. | 8–10 |
| Faraday’s law and the Ampère-Maxwell law connect changes in the two fields. Combining the component equations gives the wave equation. | 10–11 |
| The free-space wave speed is $c=1/\sqrt{\epsilon_0\mu_0}$. The square root and both zero subscripts matter. | 11 |
| The sinusoidal fields have the same phase. The book uses $E_y/B_z=E_0/B_0=c$ to relate their magnitudes in free space. | 12 |
| Example 16.2 substitutes a numerical electric field to solve for the magnetic field. Keep the substitution with the example. | 13 |

Desk selected Electromagnetism v1. General produced 17 entries and Electromagnetism produced 30. The field profile brought the speed of light into the core list, retrieved more evidence on the wave equation and field notation, and linked the wave equation and the free-space speed to p. 11 regions. It added the two stated dependencies of wave speed on permeability and permittivity in free space. The extracted citations matched their PDF pages under both profiles.

The field profile still missed an explicit relationship for transversality and did not bring permeability or permittivity high in the list. Some synonymous descriptions of propagation speed remain separate. A visual review located the wave equation and free-space speed in the original p. 11, but nearby equation runs can be split across crops. The p. 13 numerical substitution was classified with the worked example. Live model accuracy and independent review of the electromagnetism reference are pending.

## Reproduce

Set `STUDY_CHROME` to the installed Chrome executable if needed. Run the benchmark with the same source editions. The report includes the selected profile, entries and scores under each profile, cited relationships, and the normalized equation regions.

```powershell
node tests/field-benchmark.cjs "PATH_TO_ORIGINAL_CFA_BOOK_1.pdf" finance 191 193 "Reading 8"
node tests/field-benchmark.cjs "PATH_TO_OPENSTAX_CHAPTER_16.pdf" electromagnetism 8 14 "16.2"
```

The earlier browser tests used controlled model responses to exercise transcription. These benchmark runs used textbook sources and local extraction.
