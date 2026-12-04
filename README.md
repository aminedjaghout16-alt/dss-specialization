# 🎓 Specialization Advisor — DSS for University Specialization Selection

A web-based **Decision Support System (DSS)** that helps a student choose the university
specialization that best fits their profile, using the **Weighted Sum Model (WSM)**
multi-criteria decision-making method.

> 🏫 University of Guelma — Department of Computer Science
> Module: Decision Support Systems — Final Practical Project (3rd Year ISIL)

Live demo: **https://dss-specialization.vercel.app** *(after deployment)*

---

## 📑 Table of Contents

1. [Overview](#-overview)
2. [The Decision Problem](#-the-decision-problem)
3. [Use Case Diagram](#-use-case-diagram)
4. [System Architecture](#-system-architecture)
5. [Database Design (ERD)](#-database-design-erd)
6. [The Weighted Sum Model](#-the-weighted-sum-model)
7. [API Reference](#-api-reference)
8. [Request Flow (Sequence)](#-request-flow-sequence)
9. [Screens & Visualizations](#-screens--visualizations)
10. [Technologies](#-technologies)
11. [Installation](#-installation)
12. [Team & Module Ownership](#-team--module-ownership)

---

## 🔍 Overview

Choosing a specialization (Artificial Intelligence, Cybersecurity, Data Science,
Information Systems & Software Engineering) is a **multi-criteria decision problem**:
it depends on academic performance, competencies, interests and career outlook —
criteria that are *not equally important* and that are expressed on different scales.

The application lets a decision-maker (the student / advisor):

- **Manage** students, specializations, criteria and their evaluations (CRUD),
- **Weight** each criterion according to its importance (weights sum to 1),
- **Compute** a normalized weighted score for every specialization,
- **Rank** the alternatives in descending order, **detect ties**, and
- **Recommend** the best specialization — with a transparent, per-criterion explanation.

---

## 🧩 The Decision Problem

### Alternatives

| Code | Specialization |
|------|----------------|
| **P1** | Artificial Intelligence |
| **P2** | Cybersecurity |
| **P3** | Data Science |
| **P4** | Information Systems & Software Engineering |

### Evaluation criteria

| Criterion | Type | Weight | Meaning |
|-----------|------|:------:|---------|
| Programming | `Maximize` | **0.20** | Proficiency and enjoyment in algorithmic coding |
| Mathematics | `Maximize` | **0.15** | Comfort with algebra, probability, statistics |
| Alignment with competencies | `Maximize` | **0.20** | Match with the student's current skills |
| Career opportunities | `Maximize` | **0.20** | Job-market demand and growth potential |
| Difficulty | `Minimize` ⚠️ | **0.10** | Curriculum complexity (lower is better) |
| Personal interest | `Maximize` | **0.15** | Intrinsic motivation and curiosity |

Each alternative is rated on each criterion with a **score from 1 to 10**
(for *Difficulty*, a higher value means *more* difficulty — hence the minimization).

---

## 👥 Use Case Diagram

```mermaid
flowchart LR
    subgraph System["Specialization Advisor (DSS)"]
        UC1(["Manage students"])
        UC2(["Manage specializations"])
        UC3(["Manage criteria and weights"])
        UC4(["Enter evaluations 1-10"])
        UC5(["Calculate WSM scores"])
        UC6(["View ranking and ties"])
        UC7(["Get recommendation"])
        UC8(["Visualize 3D comparison"])
    end

    Student(["👤 Student"])
    Advisor(["🧑‍🏫 Advisor"])
    WSM(["WSM Engine"])

    Student --> UC1
    Student --> UC2
    Student --> UC3
    Student --> UC4
    Student --> UC5
    Student --> UC6
    Student --> UC7
    Student --> UC8

    Advisor --> UC5
    Advisor --> UC6
    Advisor --> UC7

    UC5 -.->|include| WSM
    UC7 -.->|include| WSM
```

*Every calculation and recommendation path goes through the same WSM engine
(`include` relationship) — there is a single source of truth for the math.*

---

## 🏗️ System Architecture

Three-layer architecture with a clean separation between the decision logic,
the data access and the user interface:

```mermaid
flowchart TB
    subgraph Frontend["🖥️ Frontend (Presentation layer)"]
        HTML["index.html<br/>SPA shell + hash routing"]
        APP["app.js<br/>views, forms, tables, charts"]
        SCENE["scene.js<br/>Three.js 3D pillar scene"]
        CSS["app.css<br/>styling"]
    end

    subgraph Backend["⚙️ Backend (Application layer)"]
        API["api.php<br/>JSON REST endpoints"]
        WSM["wsm.php<br/>Weighted Sum Model engine"]
        HELP["helpers.php<br/>validation & JSON responses"]
    end

    subgraph Data["🗄️ Data (Persistence layer)"]
        DB["db.php<br/>PDO connection"]
        CONF["config.php<br/>credentials (env overrides)"]
        MYSQL[("MySQL<br/>specialization_dss")]
    end

    HTML --> APP
    APP -->|"fetch (JSON)"| API
    APP --- SCENE
    HTML -.-> CSS

    API --> HELP
    API --> WSM
    API --> DB
    WSM --> DB
    DB --> CONF
    DB --> MYSQL
```

- **Frontend** never talks to MySQL directly — it only consumes JSON.
- **Backend** re-validates everything (the API is the security boundary).
- **Decision logic** (`wsm.php`) is isolated, testable and reusable.

---

## 🗄️ Database Design (ERD)

```mermaid
erDiagram
    STUDENTS ||--o{ EVALUATIONS : "gives"
    SPECIALIZATIONS ||--o{ EVALUATIONS : "receives"
    CRITERIA ||--o{ EVALUATIONS : "evaluated by"

    STUDENTS {
        int id PK
        varchar name "unique"
        varchar email "unique"
        decimal average "0..20"
        timestamp created_at
        timestamp updated_at
    }
    SPECIALIZATIONS {
        int id PK
        varchar code UK "P1..P4"
        varchar name UK
    }
    CRITERIA {
        int id PK
        varchar name UK
        enum type "max | min"
        decimal weight "0..1, sum = 1"
    }
    EVALUATIONS {
        int id PK
        int student_id FK
        int specialization_id FK
        int criterion_id FK
        tinyint score "1..10"
    }
```

**Integrity rules enforced by the schema**

- `EVALUATIONS` has a composite **UNIQUE (student, specialization, criterion)** — no duplicate ratings.
- All foreign keys are **ON DELETE CASCADE** — deleting a student cleans up their evaluations.
- **CHECK constraints**: `score BETWEEN 1 AND 10`, `weight BETWEEN 0 AND 1`,
  `type IN ('max','min')`.
- Timestamps (`created_at`, `updated_at`) for traceability.

---

## 🧮 The Weighted Sum Model

### Step 1 — Normalize each criterion to a 0–1 scale

Because criteria live on different scales and directions, each rating `x_ij`
(alternative *i*, criterion *j*) is normalized according to the criterion type:

$$
r_{ij} =
\begin{cases}
\dfrac{x_{ij}}{\max_k x_{kj}} & \text{if criterion } j \text{ is **maximized**} \\[2ex]
\dfrac{\min_k x_{kj}}{x_{ij}} & \text{if criterion } j \text{ is **minimized**}
\end{cases}
$$

- Maximize: the **best** rating becomes `1.0`, the others are proportional.
- Minimize (*Difficulty*): the **least difficult** alternative becomes `1.0`.

### Step 2 — Aggregate with the weights

$$
S_i \;=\; \sum_{j=1}^{n} w_j \cdot r_{ij}, \qquad \sum_{j=1}^{n} w_j = 1
$$

### Step 3 — Rank, detect ties, recommend

- Alternatives are sorted by **descending** score.
- Scores are compared at **4 decimal places**; equal scores **share a rank** (tie flagged).
- The alternative with the highest score is **recommended**, with an explanation:
  margin over the runner-up, largest contributing criteria, weakest point.

### Worked example (seeded data — student *Amina Benali*)

| Rank | Specialization | Score | Note |
|:---:|---|:---:|---|
| 🥇 1 | Artificial Intelligence | **0.9278** | Recommended |
| 🥈 2 | Data Science | 0.8700 | |
| 🥉 3 | Information Systems & Soft. Eng. | 0.7694 | |
| 4 | Cybersecurity | 0.7138 | |

```mermaid
flowchart LR
    A["Raw scores 1–10<br/>(evaluations table)"] --> B["Normalize<br/>max: x/max · min: min/x"]
    B --> C["Multiply by weights<br/>w_j · r_ij"]
    C --> D["Sum per alternative<br/>S_i = Σ contributions"]
    D --> E["Sort descending<br/>detect ties (4 decimals)"]
    E --> F["Recommend the top ranked<br/>+ explanation"]
```

---

## 🔌 API Reference

Single JSON entry point: `public/api.php`

| Endpoint | Method | Description |
|----------|:------:|-------------|
| `?resource=students` | GET | List all students |
| `?resource=specializations` | GET | List all specializations |
| `?resource=criteria` | GET | List all criteria + weights |
| `?resource=evaluations&student=N` | GET | One student's full evaluation matrix |
| `?resource=calculate&student=N` | GET | **Run the WSM**: ranking, ties, contributions, recommendation |
| `POST body → save` | POST | Persist students / specializations / criteria / evaluations (transactional) |

**Example response** (`?resource=calculate&student=1`, abridged):

```json
{
  "ranking": [
    { "rank": 1, "name": "Artificial Intelligence", "score": 0.9278, "tied": false },
    { "rank": 2, "name": "Data Science",            "score": 0.8700, "tied": false }
  ],
  "recommendation": {
    "specialization": "Artificial Intelligence",
    "margin": 0.0578,
    "top_contributors": ["Alignment with competencies", "Career opportunities"]
  }
}
```

---

## 🔁 Request Flow (Sequence)

```mermaid
sequenceDiagram
    actor User
    participant FE as Frontend (app.js)
    participant API as api.php
    participant WSM as wsm.php (WSM engine)
    participant DB as MySQL

    User->>FE: Select student + click "Calculate"
    FE->>API: GET ?resource=calculate&student=1
    API->>DB: SELECT evaluations, criteria, specializations
    DB-->>API: rows
    API->>WSM: normalize → weight → rank → detect ties
    WSM-->>API: ranking + contributions + recommendation
    API-->>FE: JSON
    FE->>User: Ranking table + explanation + 3D pillars
```

---

## 📊 Screens & Visualizations

| Screen | Content |
|---|---|
| **Recommendation** | Best specialization banner, explanation bullets, ranking table, stacked contribution chart, **3D pillar scene** (pillar height = weighted score), expandable score breakdown |
| **Students** | CRUD table — name, email, average /20 |
| **Specializations** | CRUD table — unique code + name |
| **Criteria** | CRUD table — type (max/min) and weight, live weight-sum validator |
| **Scores** | Evaluation matrix — enter 1–10 ratings per specialization × criterion |

The 3D scene runs fully offline (Three.js is bundled in `assets/vendor/`).

---

## 🛠️ Technologies

| Layer | Stack |
|---|---|
| Frontend | HTML5, CSS3, vanilla JavaScript (ES6), Three.js r149 (3D) |
| Backend | PHP 8 (PDO, prepared statements), JSON REST API |
| Database | MySQL 8 / MariaDB 10.5+ (utf8mb4, CHECK constraints) |

---

## 🚀 Installation

### Requirements
PHP 8.0+ with `pdo_mysql`, MySQL 8.0.16+ / MariaDB 10.5+.

### With XAMPP
1. Copy the project into `C:\xampp\htdocs\dss-specialization\`.
2. Start **Apache** and **MySQL** from the XAMPP Control Panel.
3. Import the database: open `http://localhost/phpmyadmin` → *Import* → run
   `database/schema.sql` then `database/seed.sql`
   (or simply run `php bin/setup.php`).
4. Open `http://localhost/dss-specialization/public/`.

### With PHP's built-in server
```bash
php bin/setup.php          # creates DB + tables + sample data (--reset to wipe)
php -S localhost:8000 -t public
# → http://localhost:8000
```

### Deployment (Vercel + external MySQL)
The backend reads its credentials from environment variables, so hosting only needs:

| Variable | Example |
|---|---|
| `DB_HOST` | `modlu4.h.filess.io` |
| `DB_PORT` | `61031` |
| `DB_NAME` | `specialization_dss` |
| `DB_USER` | `…` |
| `DB_PASS` | `…` |

---

## 👥 Team & Module Ownership

| Module | Owner | Key files |
|---|---|---|
| 🗄️ **Database** | Student A | `database/schema.sql`, `database/seed.sql`, `bin/setup.php` |
| ⚙️ **Backend** | Student B | `public/api.php`, `src/wsm.php`, `src/db.php`, `src/helpers.php`, `config/config.php` |
| 🖥️ **Frontend** | Student C | `public/index.html`, `public/assets/app.js`, `public/assets/scene.js`, `public/assets/app.css` |

---

## 📄 License

Released for educational purposes — University of Guelma, DSS module 2026/2027.
