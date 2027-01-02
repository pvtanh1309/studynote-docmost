<div align="center">
    <h1><b>Docmost</b></h1>
    <p>
        Open-source collaborative wiki and documentation software.
        <br />
        <a href="https://docmost.com"><strong>Website</strong></a> | 
        <a href="https://docmost.com/docs"><strong>Documentation</strong></a> |
        <a href="https://twitter.com/DocmostHQ"><strong>Twitter / X</strong></a>
    </p>
</div>
<br />

<p align="center">
<img alt="editor" src="https://docmost.com/screenshots/editor.png" width="70%">
</p>

## Getting started

To get started with Docmost, please refer to our [documentation](https://docmost.com/docs) or try our [cloud version](https://docmost.com/pricing) .

## Features

- Real-time collaboration
- Bases with table, kanban, calendar and timeline views (paid)
- Integrations with GitHub, GitLab, Jira, Azure DevOps, Linear, Figma and Microsoft 365 (paid)
- Spaces
- Permissions management
- Groups
- Nested pages with drag-and-drop
- Tables (resizable columns, merged cells, header rows and cell colors)
- Diagrams (Draw.io, Excalidraw and Mermaid)
- Math equations (KaTeX)
- Callouts and toggle blocks
- Synced blocks
- Page labels
- Comments with resolvable threads
- Page history
- Public sharing
- Search
- File attachments
- Embeds (Airtable, Loom, Miro and more)
- Import and export (Markdown, HTML, ZIP and Notion import)
- Print to PDF
- @mentions for people and pages
- Markdown and keyboard shortcuts
- Dark mode
- Default viewing or editing mode for pages
- Translations (12+ languages)

### Paid editions

- Bases (table, kanban, calendar and timeline views)
- Integrations (GitHub, GitLab, Jira, Azure DevOps, Linear, Figma and Microsoft 365)
- SSO (SAML 2.0 and OIDC)
- LDAP
- SCIM provisioning
- MFA (TOTP)
- AI (chat, writing assistant, AI answers and MCP), with cloud or local models
- REST API
- Full-text search in PDF and DOCX attachments
- Confluence, DOCX and PDF import
- Templates
- Page-level permissions
- Page verification and approval
- Public sharing and export controls per workspace or space

### Screenshots

<p align="center">
<img alt="home" src="https://docmost.com/screenshots/home.png" width="70%">
    
#### Bases
<img alt="base" src="https://docmost.com/screenshots/base_table.png" width="70%">
    
#### Timeline
<img alt="timeline" src="https://docmost.com/screenshots/features/timeline.png" width="70%">
    
#### Kanban
<img alt="kanban" src="https://docmost.com/screenshots/base_kanban.png" width="70%">
    
#### Calendar
<img alt="calendar" src="https://github.com/user-attachments/assets/a08d23e0-fea6-418d-ba21-69648f3ee95b" width="70%">
</p>

### Changes in this fork

This repository is based on [Docmost](https://github.com/docmost/docmost) and is not affiliated with it.

- Export pages and spaces to Word (.docx) and PDF in the community edition. Linked pages can be embedded in single-page exports.
- Import Word, PDF and PowerPoint (.pptx) files as editable pages, with images stored as page attachments.
- Embed PowerPoint files in a page as PDF, converted by Gotenberg.
- Search the names and text of PDF, Word, PowerPoint, text and Markdown attachments. PDF text is read with Poppler when it is installed, as it is in the `Dockerfile` image.
- Ask questions about pages and attachments in a chat window, with links to the sources. The answers come from a separate service in [study-ai](study-ai), set with `STUDY_AI_URL`; only the workspace owner can use it. The model settings in that window choose between an API key for Claude, Gemini or DeepSeek, stored encrypted, and the Claude Code or Codex CLI. The window also shows the tokens used and their estimated cost.
- Enterprise Edition code is removed, along with the screens that depended on it.
- Docker Compose reads secrets from `.env`, pins image versions, waits for healthy dependencies and runs Gotenberg for PDF conversion.

### License
Docmost core and the changes in this fork are licensed under the open-source AGPL 3.0 license.  
The code of the Docmost Enterprise Edition is not part of this repository.

### Contributing

See the [development documentation](https://docmost.com/docs/self-hosting/development)

## Thanks
Special thanks to;

<img width="100" alt="Crowdin" src="https://github.com/user-attachments/assets/a6c3d352-e41b-448d-b6cd-3fbca3109f07" />

[Crowdin](https://crowdin.com/) for providing access to their localization platform.


<img width="48" alt="Algolia-mark-square-white" src="https://github.com/user-attachments/assets/6ccad04a-9589-4965-b6a1-d5cb1f4f9e94" />

[Algolia](https://www.algolia.com/) for providing full-text search to the docs.

