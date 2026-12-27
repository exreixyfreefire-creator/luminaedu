/* ============================================================
   LUMINA EDU LK v2 — 2019 NEW A/L SYLLABUS & TEACHER REGISTRY
   - Strictly English UI labels
   - Chemistry Unit 07 is strictly ONE single unit: "07. Organic Chemistry"
   - Physics explicitly includes "04. Optics"
   - Biology (Sashanka Dhanujaya) papers enforce Sinhala Medium only
   - Every year, class button, and lesson is editable/hideable in Admin Panel
   ============================================================ */

window.LuminaSyllabus = {
  years: ["2026", "2027", "2028", "2029"],

  categories: [
    { id: "theory", label: "Theory", icon: "fa-book-open", desc: "Complete syllabus theory lessons & tutes" },
    { id: "revision", label: "Revision", icon: "fa-bolt", desc: "Fast-track revision recordings & unit reviews" },
    { id: "papers", label: "Papers", icon: "fa-file-lines", desc: "Full Papers, Main Papers, Half Papers & Markings" }
  ],

  teachers: [
    {
      id: "bio_sashanka",
      name: "Sashanka Dhanujaya",
      subjectId: "biology",
      subjectName: "Biology",
      accent: "#22c55e",
      icon: "fa-dna",
      papersSinhalaOnly: true, // Strictly Sinhala Medium for Biology Papers
      paperStructure: "video_pdf_pair",
      supports: { theory: true, revision: true, papers: true, fullPaper: true, mainPaper: true, halfPaper: true }
    },
    {
      id: "maths_ruwan",
      name: "Ruwan Darshana",
      subjectId: "combined_maths",
      subjectName: "Combined Mathematics",
      accent: "#3b82f6",
      icon: "fa-square-root-variable",
      papersSinhalaOnly: false,
      paperStructure: "video_pdf_pair",
      supports: { theory: true, revision: true, papers: true, fullPaper: true, mainPaper: true, halfPaper: true }
    },
    {
      id: "chem_amila",
      name: "Amila Dasanayake",
      subjectId: "chemistry",
      subjectName: "Chemistry",
      accent: "#f59e0b",
      icon: "fa-flask",
      papersSinhalaOnly: false,
      paperStructure: "multi_medium_set",
      supports: { theory: true, revision: true, papers: true, fullPaper: true, mainPaper: true, halfPaper: true }
    },
    {
      id: "phy_anuradha",
      name: "Anuradha Perera",
      subjectId: "physics",
      subjectName: "Physics",
      accent: "#38bdf8",
      icon: "fa-atom",
      papersSinhalaOnly: false,
      paperStructure: "ap_main_full_set", // Handles MCQ, Essay, Reviews, Markings, Discussion SM/EM
      supports: { theory: true, revision: true, papers: true, fullPaper: true, mainPaper: true, halfPaper: true }
    },
    {
      id: "phy_darshana",
      name: "Darshana Ukuwela",
      subjectId: "physics",
      subjectName: "Physics",
      accent: "#a855f7",
      icon: "fa-wave-square",
      papersSinhalaOnly: false,
      paperStructure: "du_speed_tute_pair",
      supports: { theory: true, revision: true, papers: true, fullPaper: true, mainPaper: true, halfPaper: true }
    }
  ],

  // 2019 New Sri Lanka A/L Syllabus (Dynamic — editable via Admin Panel)
  defaultSyllabus: {
    biology: [
      { id: "bio_01", order: 1, title: "01. Introduction to Biology", hidden: false },
      { id: "bio_02", order: 2, title: "02. Chemical and Cellular Basis of Life", hidden: false },
      { id: "bio_03", order: 3, title: "03. Evolution and Diversity of Organisms", hidden: false },
      { id: "bio_04", order: 4, title: "04. Plant Form and Function", hidden: false },
      { id: "bio_05", order: 5, title: "05. Animal Form and Function", hidden: false },
      { id: "bio_06", order: 6, title: "06. Genetics", hidden: false },
      { id: "bio_07", order: 7, title: "07. Molecular Biology and Recombinant DNA Technology", hidden: false },
      { id: "bio_08", order: 8, title: "08. Environmental Biology", hidden: false },
      { id: "bio_09", order: 9, title: "09. Microbiology", hidden: false },
      { id: "bio_10", order: 10, title: "10. Applied Biology", hidden: false }
    ],
    chemistry: [
      { id: "chem_01", order: 1, title: "01. Atomic Structure", hidden: false },
      { id: "chem_02", order: 2, title: "02. Structure and Bonding", hidden: false },
      { id: "chem_03", order: 3, title: "03. Chemical Calculations", hidden: false },
      { id: "chem_04", order: 4, title: "04. Gaseous State of Matter", hidden: false },
      { id: "chem_05", order: 5, title: "05. Energetics", hidden: false },
      { id: "chem_06", order: 6, title: "06. Chemistry of s, p and d Block Elements", hidden: false },
      // Strictly 1 combined Organic unit as requested (never split into 4 units)
      { id: "chem_07", order: 7, title: "07. Organic Chemistry", hidden: false },
      { id: "chem_08", order: 8, title: "08. Chemical Kinetics", hidden: false },
      { id: "chem_09", order: 9, title: "09. Equilibrium", hidden: false },
      { id: "chem_10", order: 10, title: "10. Electrochemistry", hidden: false },
      { id: "chem_11", order: 11, title: "11. Industrial Chemistry and Environmental Pollution", hidden: false }
    ],
    physics: [
      { id: "phy_01", order: 1, title: "01. Measurement", hidden: false },
      { id: "phy_02", order: 2, title: "02. Mechanics", hidden: false },
      { id: "phy_03", order: 3, title: "03. Oscillations and Waves", hidden: false },
      // Explicitly included Optics unit as requested
      { id: "phy_04", order: 4, title: "04. Optics", hidden: false },
      { id: "phy_05", order: 5, title: "05. Thermal Physics", hidden: false },
      { id: "phy_06", order: 6, title: "06. Gravitational Fields", hidden: false },
      { id: "phy_07", order: 7, title: "07. Electrostatic Fields", hidden: false },
      { id: "phy_08", order: 8, title: "08. Magnetic Fields", hidden: false },
      { id: "phy_09", order: 9, title: "09. Current Electricity", hidden: false },
      { id: "phy_10", order: 10, title: "10. Electronics", hidden: false },
      { id: "phy_11", order: 11, title: "11. Mechanical Properties of Matter", hidden: false },
      { id: "phy_12", order: 12, title: "12. Matter and Radiation", hidden: false }
    ],
    combined_maths: [
      { id: "cm_01", order: 1, title: "01. Pure: Real Numbers, Functions & Inequalities", hidden: false },
      { id: "cm_02", order: 2, title: "02. Pure: Quadratic Equations & Polynomials", hidden: false },
      { id: "cm_03", order: 3, title: "03. Pure: Trigonometry", hidden: false },
      { id: "cm_04", order: 4, title: "04. Pure: Coordinate Geometry (Straight Line & Circle)", hidden: false },
      { id: "cm_05", order: 5, title: "05. Pure: Limits & Differentiation", hidden: false },
      { id: "cm_06", order: 6, title: "06. Pure: Integration", hidden: false },
      { id: "cm_07", order: 7, title: "07. Pure: Series, Matrices & Determinants", hidden: false },
      { id: "cm_08", order: 8, title: "08. Pure: Complex Numbers, Permutations & Binomial", hidden: false },
      { id: "cm_09", order: 9, title: "09. Applied: Vectors & Kinematics", hidden: false },
      { id: "cm_10", order: 10, title: "10. Applied: Newton's Laws, Equilibrium & Friction", hidden: false },
      { id: "cm_11", order: 11, title: "11. Applied: Work, Power, Energy & Impulse", hidden: false },
      { id: "cm_12", order: 12, title: "12. Applied: Circular Motion, SHM & Centre of Mass", hidden: false },
      { id: "cm_13", order: 13, title: "13. Applied: Probability & Statistics", hidden: false }
    ]
  },

  // Medium Full Names (displayed ONLY when present for a paper)
  mediumLabels: {
    sm: "Sinhala Medium",
    em: "English Medium",
    tm: "Tamil Medium"
  },

  // Sample structured paper & recording data (replaced automatically by live Firebase/Backend data)
  sampleResources: {
    "2027_papers_phy_anuradha": [
      {
        id: "ap_2027_mp_06",
        title: "2027 Main Paper 06",
        paperType: "Main Paper",
        date: "2026-12-20",
        sections: [
          {
            label: "Download or View MCQ Paper",
            kind: "pdf",
            mediums: {
              sm: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
              em: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
              tm: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf"
            }
          },
          {
            label: "Download or View Essay Paper",
            kind: "pdf",
            mediums: {
              sm: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
              em: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
              tm: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf"
            }
          },
          {
            label: "MCQ Reviews & Marking",
            kind: "pdf",
            mediums: {
              sm: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
              em: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf"
            }
          },
          {
            label: "MCQ Discussion Recording",
            kind: "video",
            mediums: {
              sm: "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
            }
          }
        ]
      }
    ],
    "2027_papers_bio_sashanka": [
      {
        id: "sd_2027_p_04",
        title: "2027 Unit 03 Full Paper Discussion",
        paperType: "Full Paper",
        date: "2026-11-28",
        sections: [
          {
            label: "Download or View Paper PDF",
            kind: "pdf",
            // Bio strictly Sinhala Medium only
            mediums: {
              sm: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf"
            }
          },
          {
            label: "Paper Discussion Recording",
            kind: "video",
            mediums: {
              sm: "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
            }
          }
        ]
      }
    ]
  }
};
