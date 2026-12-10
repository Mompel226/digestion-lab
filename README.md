<div align="center">

<h1>🍽️ &nbsp;Digestion Lab</h1>

**Cambridge IGCSE Biology 0610 · Topic 7 — Human nutrition**

[![Open the lab](https://img.shields.io/badge/▶_Open_the_lab-0969DA?style=for-the-badge&logoColor=white)](https://nlcsbiology.com/digestion-lab/)

![14 stations](https://img.shields.io/badge/14-stations-3D7A54)
![123 questions](https://img.shields.io/badge/123-questions-8F5D09)
![Marks itself](https://img.shields.io/badge/questions-mark_themselves-0B6A8C)
![No sign-up](https://img.shields.io/badge/students-no_sign--up_needed-6FA287)

by **Dr Daniel Mompel Riera**

</div>

![The Digestion Lab: the alimentary canal on the left, a station open on the right](docs/img/screen.jpg)

---

## What a student does

Click any organ on the canal and work through that station: what the exam wants, what it
actually looks like, and questions that say right or wrong — never the answer. Or press
**Follow the food**: five scenes (ingestion, digestion, absorption, assimilation, egestion) carry
a meal from mouth to anus and open the station for each.

|  |  |
|---|---|
| 🫃 **14 stations** | diet · the canal · mouth and teeth · salivary glands · epiglottis · oesophagus · stomach · liver and gall bladder · pancreas · small intestine · large intestine · rectum and anus · molecules and enzymes · the practicals |
| ✍️ **123 questions** | fill the gaps · drag & drop · multiple choice · put in order · match up · sort into groups · set the pH |
| 🔬 **Real pictures** | dissections, micrographs and photographs, not diagrams of diagrams |
| 🧪 **A practical you run** | the visking tubing experiment — nothing happens unless you act |
| 📖 **A shared glossary** | one wording per term, the same in every lab; press 한국어, 中文 or 日本語 to see each word's name in Korean, Chinese or Japanese (the definitions stay in English) |
| 🗣 **Command phrases** | a button beside the glossary: what the words after the command word ask for (*State why* wants a reason, *Describe the results* none), one line a phrase, each with a real exam question |
| 🎓 **IB and beyond, your choice** | a switch at the top of every station's Learn tab, *Show IB and beyond the syllabus*: on the first time a pupil opens the lab; turned off, it hides the IB lines and the ideas beyond the IGCSE syllabus, and the lab remembers the choice |
| ✏️ **Typed answers** | hyphens and spaces do not count (*semi-permeable* = *semipermeable*); the right word with another ending or a small spelling slip counts as right, shown in amber with a short note so the pupil puts it right; a word that could be another term is never accepted by its sound |

> [!NOTE]
> **The right answers are stored only as scrambled fingerprints.** The lab can tell a student they
> are wrong, but its questions cannot show what *right* is. The explanations of the multiple-choice
> options are published with the lab, scrambled, for the pupils whose teacher gives them the Accommodation:
> each sees an explanation after a second wrong try. Someone who unscrambles them could learn an
> answer. How that works is explained below.

## Where it sits

One of the labs behind the [Human Body Hub](https://nlcsbiology.com/human-body-hub/), which
is one shelf of the [Biology Hub](https://nlcsbiology.com/biology-hub/) — the front door to
every Biology app here. The **← The body** button goes back up.

> [!TIP]
> **Want your students' scores in a spreadsheet of your own?**
> Set it up once, for every lab at the same time:
> **[Would you like to see how your students are doing?](https://github.com/Mompel226/biology-hub#-would-you-like-to-see-how-your-students-are-doing)**

<details>
<summary><b>Behind the scenes</b> — how this lab works, in plain English</summary>

<br>

**The drawing you click.** The alimentary canal is not a picture — it is a drawing the page can
move around in, so when you choose an organ the view travels to it and settles, and small
animations play where they help. It is the same drawing at every size, so it stays sharp on a
phone and on a projector.

**Why the right answers are not in the page.** This is the part worth understanding.

Anything a web page can show, a student can find by digging around in it. So the answers are
never sent to the student at all. Instead, each question carries a *scrambled fingerprint* of
its answer. When a student answers, the page scrambles what they typed in exactly the same way
and compares the two fingerprints. The same answer always makes the same fingerprint, so a match
means they were right.

The trick is that scrambling only works one way. You cannot start from a fingerprint and work
back to the answer — so no fingerprint, and nothing a student can dig out of one, can say
what the right answer is. The lab can only ever tell them *not that one*.

The real answers live in one file on my own computer, which is never published. That is also
why nobody else can rebuild this lab's questions, even if they copy everything else.

**The one exception: the explanations (since 8 October 2026).** For a pupil whose teacher has
switched on the Accommodation, the page fetches `js/data/whys.js` and, after a second, different
wrong try at a multiple-choice question, shows the explanation of each option they chose. That file
is public like every file here and scrambled with a key the page itself carries, so it is not a
secret: no other pupil's page fetches it, but someone who unscrambles it by hand could learn which
options are right.

**The answers for teachers (since 18 November 2026).** `js/data/answers.lock.json` holds this lab's answers and
explanations, **locked** (AES-256 encryption). The lab's pages never load it. Only the Biology Hub's teacher page opens it,
when a teacher presses **Show the answers** on Homework analysis, with a key kept in the labs script's settings and on the
author's computer, never in this repository. Without that key the file cannot be read. How it works, and what it means for a
school running its own copy: the Biology Hub's README, *Teacher mode, and the teacher page*.

**What is shared with the other labs.** The part that draws a question, handles the dragging and
does the marking is identical in every lab, so it is kept in one place and copied in whenever a
lab is rebuilt. Fix something once and every lab gets the fix. The glossary works the same way —
one wording per term, everywhere, so *emulsification* never means two things.

What belongs to this lab alone is its content: the 14 stations, the 123 questions, and the
photographs.

**Rebuilding it** (only needed if you change the content). One command reads the master file
with the answers in it and writes out the published version with only the fingerprints. It
refuses to finish unless every single answer still marks correctly — so a mistake in the
content stops the lab being published rather than reaching a student.

The `tools/` named here stay on Daniel's computer: they are not in this repository (since 18 Oct 2026).

```
node tools/build.mjs
```

**Copying it for your own school.** Everything the page needs is in this repository, so a copy
runs straight away. What you cannot do is change the questions, because the file with the
answers was never published. If you just want to use the lab with your classes, you do not need
a copy at all — send your students the link.

Photograph credits: [`assets/photos/CREDITS.md`](assets/photos/CREDITS.md).

Pronunciation: the 🔊 UK and 🔊 US buttons beside the hard words play the Cambridge Dictionary's own recordings from its website (© Cambridge University Press & Assessment; nothing of theirs is stored here), with Wikimedia Commons recordings as the backup: [`assets/say/CREDITS.md`](assets/say/CREDITS.md).

</details>

Made by **Dr Daniel Mompel Riera** ·
[dmompelriera@nlcsjeju.kr](mailto:dmompelriera@nlcsjeju.kr)

## Licence

| What | Licence |
|---|---|
| **The software** — everything that runs: JavaScript, Apps Script, Python, Swift, HTML structure, CSS, build tools | [AGPL-3.0](LICENSE) |
| **The teaching material** — question text, explanations, diagrams and images I made, wherever they are stored | [CC BY-NC-SA 4.0](LICENSE-CONTENT) |

**In plain English.** Use it, change it, run it for your students — free, and you never need to ask.
If you change the software and let anyone else use it, *including over a network*, you have to publish
your source under the same licence. You may not sell the teaching material or use it commercially, and
the credit has to stay.

**Not covered:** third-party images and media keep their own licences — see the picture credits.

© 2026 Dr Daniel Mompel Riera. I hold the copyright, so I can grant other terms: if you want to use any of
this commercially, ask me at <dmompelriera@nlcsjeju.kr>.
