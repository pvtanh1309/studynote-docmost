import * as path from 'path';
import { load } from 'cheerio';
import {
  addImage,
  ImportedDocument,
  ImportedImage,
  readOfficeArchive,
} from './imported-document';

type XmlNode = any;
type Relationships = Map<string, { target: string; external: boolean }>;
type ListItem = { level: number; tag: 'ul' | 'ol'; html: string };

const PRESENTATION = 'ppt/presentation.xml';
const SKIPPED_PLACEHOLDERS = ['sldNum', 'dt', 'ftr', 'hdr'];

const escapeHtml = (text: string) =>
  text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const childrenOf = (node: XmlNode, name?: string): XmlNode[] =>
  (node?.children ?? []).filter(
    (child: XmlNode) => child.type === 'tag' && (!name || child.name === name),
  );

/** Follows a path of element names and returns the first match. */
const find = (node: XmlNode, ...names: string[]): XmlNode | undefined =>
  names.reduce((current, name) => childrenOf(current, name)[0], node);

const isOn = (value?: string) => value === '1' || value === 'true';

/**
 * Converts a presentation to HTML, one section per slide.
 * Charts, SmartArt and speaker notes are left out.
 */
export async function pptxToHtml(buffer: Buffer): Promise<ImportedDocument> {
  const files = await readOfficeArchive(buffer);
  const images: ImportedImage[] = [];
  // A logo repeated on every slide is stored once
  const imageHtml = new Map<string, string>();

  const readXml = (name: string): XmlNode | undefined => {
    const data = files.get(name);
    return data && load(data.toString('utf8'), { xml: true }).root()[0];
  };

  const readRelationships = (name: string): Relationships => {
    const folder = path.posix.dirname(name);
    const root = readXml(
      `${folder}/_rels/${path.posix.basename(name)}.rels`,
    );
    return new Map(
      childrenOf(find(root, 'Relationships'), 'Relationship').map(
        ({ attribs }) => {
          const external = attribs.TargetMode === 'External';
          const target = external
            ? attribs.Target
            : path.posix.resolve('/', folder, attribs.Target).slice(1);
          return [attribs.Id, { target, external }];
        },
      ),
    );
  };

  const renderSlide = (name: string): string => {
    const relationships = readRelationships(name);

    const renderRun = (run: XmlNode): string => {
      if (run.name === 'a:br') return '<br>';
      if (run.name !== 'a:r' && run.name !== 'a:fld') return '';

      const text = (find(run, 'a:t')?.children ?? [])
        .map((node: XmlNode) => node.data ?? '')
        .join('');
      if (!text) return '';

      const props = find(run, 'a:rPr');
      const { b, i, u, strike } = props?.attribs ?? {};
      let html = escapeHtml(text);
      if (isOn(b)) html = `<strong>${html}</strong>`;
      if (isOn(i)) html = `<em>${html}</em>`;
      if (u && u !== 'none') html = `<u>${html}</u>`;
      if (strike && strike !== 'noStrike') html = `<s>${html}</s>`;

      const link = relationships.get(
        find(props, 'a:hlinkClick')?.attribs['r:id'],
      );
      return link?.external && /^(https?:|mailto:)/i.test(link.target)
        ? `<a href="${escapeHtml(link.target)}">${html}</a>`
        : html;
    };

    const renderText = (body: XmlNode, bulletsByDefault = false): string => {
      let html = '';
      let items: ListItem[] = [];
      const flush = () => {
        html += renderList(items);
        items = [];
      };

      for (const paragraph of childrenOf(body, 'a:p')) {
        const content = childrenOf(paragraph).map(renderRun).join('');
        if (!content) continue;

        const props = find(paragraph, 'a:pPr');
        const numbered = !!find(props, 'a:buAutoNum');
        const bulleted =
          numbered ||
          !!find(props, 'a:buChar') ||
          !!find(props, 'a:buBlip') ||
          (bulletsByDefault && !find(props, 'a:buNone'));

        if (bulleted) {
          items.push({
            level: Number(props?.attribs.lvl ?? 0),
            tag: numbered ? 'ol' : 'ul',
            html: content,
          });
        } else {
          flush();
          html += `<p>${content}</p>`;
        }
      }
      flush();
      return html;
    };

    const renderShape = (shape: XmlNode): string => {
      const placeholder = find(shape, 'p:nvSpPr', 'p:nvPr', 'p:ph');
      const type = placeholder?.attribs.type;
      if (SKIPPED_PLACEHOLDERS.includes(type)) return '';

      const body = find(shape, 'p:txBody');
      if (isTitle(shape)) {
        const title = childrenOf(body, 'a:p')
          .map((paragraph) => childrenOf(paragraph).map(renderRun).join(''))
          .filter(Boolean)
          .join(' ')
          .replaceAll('<br>', ' ');
        return title && `<h2>${title}</h2>`;
      }
      // Content placeholders inherit their bullets from the slide layout
      const isContent = placeholder && (!type || type === 'body');
      return renderText(body, isContent);
    };

    const renderTable = (table: XmlNode): string => {
      const hasHeader = isOn(find(table, 'a:tblPr')?.attribs.firstRow);
      const rows = childrenOf(table, 'a:tr').map((row, index) => {
        const tag = hasHeader && index === 0 ? 'th' : 'td';
        const cells = childrenOf(row, 'a:tc')
          .filter(({ attribs }) => !isOn(attribs.hMerge) && !isOn(attribs.vMerge))
          .map((cell) => {
            const colspan = Number(cell.attribs.gridSpan) || 1;
            const rowspan = Number(cell.attribs.rowSpan) || 1;
            const content = renderText(find(cell, 'a:txBody')) || '<p></p>';
            return `<${tag} colspan="${colspan}" rowspan="${rowspan}">${content}</${tag}>`;
          });
        return `<tr>${cells.join('')}</tr>`;
      });
      return `<table><tbody>${rows.join('')}</tbody></table>`;
    };

    const renderPicture = (picture: XmlNode): string => {
      const id = find(picture, 'p:blipFill', 'a:blip')?.attribs['r:embed'];
      const target = relationships.get(id)?.target;
      const data = target && files.get(target);
      if (!data) return '';

      if (!imageHtml.has(target)) {
        const attributes = addImage(images, target, data);
        const html = Object.entries(attributes ?? {})
          .map(([key, value]) => ` ${key}="${escapeHtml(value)}"`)
          .join('');
        imageHtml.set(target, html && `<img${html}>`);
      }
      return imageHtml.get(target);
    };

    const renderNode = (node: XmlNode): string => {
      switch (node.name) {
        case 'p:sp':
          return renderShape(node);
        case 'p:pic':
          return renderPicture(node);
        case 'p:grpSp':
          return childrenOf(node).map(renderNode).join('');
        case 'p:graphicFrame': {
          const table = find(node, 'a:graphic', 'a:graphicData', 'a:tbl');
          return table ? renderTable(table) : '';
        }
        case 'mc:AlternateContent':
          return childrenOf(find(node, 'mc:Choice')).map(renderNode).join('');
        default:
          return '';
      }
    };

    const nodes = childrenOf(find(readXml(name), 'p:sld', 'p:cSld', 'p:spTree'));
    // Shapes are stored in drawing order, which can put the title last
    return [...nodes.filter(isTitle), ...nodes.filter((n) => !isTitle(n))]
      .map(renderNode)
      .join('');
  };

  const slideTargets = readRelationships(PRESENTATION);
  const slides = childrenOf(
    find(readXml(PRESENTATION), 'p:presentation', 'p:sldIdLst'),
    'p:sldId',
  );
  if (slides.length === 0) throw new Error('Presentation has no slides');

  const slideNames = new Set(
    slides.map(({ attribs }) => slideTargets.get(attribs['r:id'])?.target),
  );
  const html = [...slideNames]
    .filter((name): name is string => !!name)
    .map(renderSlide)
    .filter(Boolean)
    .join('<hr>');
  return { html, images };
}

function isTitle(node: XmlNode): boolean {
  const placeholder = find(node, 'p:nvSpPr', 'p:nvPr', 'p:ph');
  return ['title', 'ctrTitle'].includes(placeholder?.attribs.type);
}

/** Nests items under the closest previous item with a lower level. */
function renderList(items: ListItem[]): string {
  let html = '';
  let openTag = '';
  for (let i = 0; i < items.length; ) {
    const { level, tag, html: content } = items[i];
    let end = i + 1;
    while (end < items.length && items[end].level > level) end++;

    if (tag !== openTag) {
      html += `${openTag && `</${openTag}>`}<${tag}>`;
      openTag = tag;
    }
    html += `<li><p>${content}</p>${renderList(items.slice(i + 1, end))}</li>`;
    i = end;
  }
  return html + (openTag && `</${openTag}>`);
}
