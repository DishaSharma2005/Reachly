import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import * as nodeModule from "node:module";
import { describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

type ResolveHook = (
  specifier: string,
  context: { parentURL?: string },
  nextResolve: (specifier: string, context: { parentURL?: string }) => unknown
) => unknown;

(
  nodeModule as unknown as {
    registerHooks?: (hooks: { resolve: ResolveHook }) => void;
  }
).registerHooks?.({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith("./") ||
        specifier.startsWith("../") ||
        specifier.startsWith("@/")) &&
      !specifier.endsWith(".ts") &&
      context.parentURL
    ) {
      const targetUrl = specifier.startsWith("@/")
        ? new URL(`./${specifier.slice(2)}.ts`, pathToFileURL(process.cwd() + "/"))
        : new URL(`${specifier}.ts`, context.parentURL);
      const candidate = fileURLToPath(targetUrl);
      if (existsSync(candidate)) {
        return { url: pathToFileURL(candidate).href, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
});

const require = nodeModule.createRequire(import.meta.url);
const { MAX_RESUME_BYTES, validatePdfFile } =
  require("./schema.ts") as typeof import("./schema");
const { extractTextFromPdfBytes } =
  require("./pdf-parser.ts") as typeof import("./pdf-parser");
const { extractStructuredProfileFromText } =
  require("./extract-profile.ts") as typeof import("./extract-profile");

describe("validatePdfFile", () => {
  const validHeader = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]);

  it("accepts a valid PDF within 5 MB", () => {
    const res = validatePdfFile(
      { name: "resume.pdf", type: "application/pdf", size: 1024 },
      validHeader
    );
    assert.equal(res.valid, true);
  });

  it("rejects non-PDF files, empty files, oversized files, and invalid magic bytes", () => {
    assert.equal(
      validatePdfFile({ name: "notes.txt", type: "text/plain", size: 100 })
        .valid,
      false
    );
    assert.equal(
      validatePdfFile({ name: "empty.pdf", type: "application/pdf", size: 0 })
        .valid,
      false
    );
    assert.equal(
      validatePdfFile({
        name: "huge.pdf",
        type: "application/pdf",
        size: MAX_RESUME_BYTES + 1,
      }).valid,
      false
    );
    assert.equal(
      validatePdfFile(
        { name: "fake.pdf", type: "application/pdf", size: 100 },
        new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14])
      ).valid,
      false
    );
  });
});

describe("extractStructuredProfileFromText", () => {
  it("extracts full name, education, skills, experience, projects, and interests", () => {
    const resumeText = `
Ananya Sharma
ananya@example.com | +91 9876543210

Education
Indian Institute of Technology Delhi | B.Tech in Computer Science 2021 - 2025

Skills
Languages: TypeScript, Python, SQL
Frameworks: Next.js, React, Node.js

Experience
Software Engineering Intern - Acme Systems | May 2024 - Jul 2024
- Built REST APIs and reduced query latency by 30%.

Projects
Reachly Prototype
- Built a startup discovery tool using PostgreSQL.

Interests
FinTech, Developer Tools, Distributed Systems
`;

    const profile = extractStructuredProfileFromText(resumeText);
    assert.equal(profile.full_name, "Ananya Sharma");
    assert.equal(profile.education.length, 1);
    assert.match(profile.education[0].institution, /Indian Institute of Technology/i);
    assert.ok(profile.skills.includes("TypeScript"));
    assert.ok(profile.skills.includes("Next.js"));
    assert.equal(
      profile.experience.filter((e) => e.kind === "experience").length,
      1
    );
    assert.equal(
      profile.experience.filter((e) => e.kind === "project").length,
      1
    );
    assert.ok(profile.interests.includes("FinTech"));
  });

  it("leaves missing fields empty without inventing data", () => {
    const profile = extractStructuredProfileFromText(
      "Skills\nPython, PostgreSQL"
    );
    assert.equal(profile.full_name, null);
    assert.deepEqual(profile.education, []);
    assert.deepEqual(profile.experience, []);
    assert.deepEqual(profile.interests, []);
    assert.deepEqual(profile.skills, ["Python", "PostgreSQL"]);
  });

  it("handles two-column skills, MM/YYYY dates, wrapped project bullets, and ignores coding profiles / achievements", () => {
    const complexResume = `
DISHA SHARMA
user@example.com | +91 9999999999 | Faridabad, Haryana

EDUCATION
B.Tech - Computer Science and Engineering, CGPA: 8.15 (Overall) | Dronacharya College of Engineering, Gurugram | 2024 - 2028
Relevant Coursework: Data Structures & Algorithms, OOPs, DBMS
ISC (12th): 84% - ICSE (10th): 91%, Jiva Public School, Faridabad

EXPERIENCE
Software Developer Trainee, DRDO | 06/2026 - 07/2026
Hybrid
• Contributed to the development of SpeakFlow AI.
Software Developer Intern, CareEase Homecare Private Limited | 04/2026 - 07/2026
Remote
• Built backend APIs using Python, FastAPI, PostgreSQL, and Supabase.

CODING PROFILES
LeetCode, leetcode.com/example
• Solved 250+ DSA problems on LeetCode

TECHNICAL SKILLS
Languages: JavaScript (ES6), TypeScript, Python, SQL, C | Database & Auth: MongoDB, PostgreSQL, Supabase
Frontend: React.js, Next.js, Tailwind CSS | Backend: Node.js, Express.js, FastAPI

PROJECTS
Zentra Trade React.js, PostgreSQL, Stripe, Demo Link
• Built a multi-user stock trading simulation platform with OAuth and
isolated portfolio/wallet management for transactional consistency.
• Developed a transaction engine with buy/sell validation and AI Copilot
language interactions.
Wanderlust MERN Stack, Demo Link
• Developed a full-stack travel and stay booking platform.

ACHIEVEMENTS
• Top 1,500 participants in Google India's The Big Code 2026.
`;

    const profile = extractStructuredProfileFromText(complexResume);
    assert.equal(profile.full_name, "Disha Sharma");
    assert.equal(profile.education.length, 2);
    assert.match(profile.education[0].institution, /Dronacharya College/i);
    assert.equal(profile.education[0].period, "2024 - 2028");
    assert.ok(profile.skills.includes("TypeScript"));
    assert.ok(profile.skills.includes("Supabase"));
    assert.ok(profile.skills.includes("FastAPI"));
    const work = profile.experience.filter((e) => e.kind === "experience");
    const projects = profile.experience.filter((e) => e.kind === "project");
    assert.equal(work.length, 2);
    assert.equal(work[0].period, "06/2026 - 07/2026");
    assert.equal(projects.length, 2);
    assert.match(projects[0].title, /^Zentra Trade/);
    assert.match(projects[1].title, /^Wanderlust/);
  });
});

describe("extractTextFromPdfBytes", () => {
  it("extracts text from a valid text-based PDF buffer and rejects corrupt PDFs", async () => {
    const minimalPdf = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj
4 0 obj << /Length 44 >> stream
BT /F1 12 Tf 72 720 Td (Hello Reachly) Tj ET
endstream endobj
5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
xref
0 6
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000241 00000 n 
0000000334 00000 n 
trailer << /Size 6 /Root 1 0 R >>
startxref
404
%%EOF`;

    const extracted = await extractTextFromPdfBytes(
      Buffer.from(minimalPdf, "utf8")
    );
    assert.equal(extracted, "Hello Reachly");

    await assert.rejects(() =>
      extractTextFromPdfBytes(Buffer.from("%PDF-1.4\ncorrupt", "utf8"))
    );
  });
});
