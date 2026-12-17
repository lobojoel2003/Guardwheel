import { PDFDocument, StandardFonts, rgb, type Color, type PDFFont, type PDFPage } from 'pdf-lib';
import { ringGeometry } from '../brand/logo.ts';
import { centroid, pointsToPath } from '../domain/geometry.ts';
import type { Facility } from '../domain/types.ts';
import { standColor, standInk } from '../ui/colors.ts';

export const LETTER: [number, number] = [612, 792];
export const LETTER_LANDSCAPE: [number, number] = [792, 612];

export function hex(value: string): Color {
	const v = value.replace('#', '');
	return rgb(
		parseInt(v.slice(0, 2), 16) / 255,
		parseInt(v.slice(2, 4), 16) / 255,
		parseInt(v.slice(4, 6), 16) / 255
	);
}

export const INK = hex('#0b2a3c');
export const INK2 = hex('#35505f');
export const MUTED = hex('#627987');
export const LINE = hex('#dbe5ea');
export const ZEBRA = hex('#f4f8fa');
export const WATER = hex('#1fa6c9');
export const RED = hex('#e5383b');
export const CRITICAL = hex('#dc3c3d');
export const WHITE = rgb(1, 1, 1);

/** Characters in WinAnsi beyond Latin-1 that the standard fonts can draw. */
const WIN_ANSI_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');

/** Makes text safe for the standard PDF fonts. */
export function clean(text: string): string {
	return text
		.replace(/→/g, '->')
		.replace(/←/g, '<-')
		.replace(/≥/g, '>=')
		.replace(/≤/g, '<=')
		.replace(/×/g, 'x')
		.replace(/[\u2009\u202f]/g, ' ')
		.split('')
		.filter((ch) => {
			const code = ch.charCodeAt(0);
			return (
				(code >= 0x20 && code <= 0x7e) ||
				(code >= 0xa0 && code <= 0xff) ||
				WIN_ANSI_EXTRA.has(ch) ||
				ch === '\n'
			);
		})
		.join('');
}

export interface Column {
	header: string;
	/** Relative width. */
	width: number;
	align?: 'left' | 'right' | 'center';
}

export interface Cell {
	text: string;
	bold?: boolean;
	fill?: string;
	color?: string;
}

export type CellInput = string | Cell;

interface WriterOptions {
	size?: [number, number];
	margin?: number;
	title: string;
	footer: string;
}

/**
 * A small flowing-layout writer on top of pdf-lib: headings, wrapped
 * paragraphs, bullet lists, tables that break across pages, and a facility
 * diagram. Page numbers are stamped when the document is finished.
 */
export class PdfWriter {
	doc!: PDFDocument;
	font!: PDFFont;
	bold!: PDFFont;
	page!: PDFPage;
	y = 0;
	readonly size: [number, number];
	readonly margin: number;
	readonly title: string;
	readonly footer: string;

	private constructor(options: WriterOptions) {
		this.size = options.size ?? LETTER;
		this.margin = options.margin ?? 54;
		this.title = options.title;
		this.footer = options.footer;
	}

	static async create(options: WriterOptions): Promise<PdfWriter> {
		const writer = new PdfWriter(options);
		writer.doc = await PDFDocument.create();
		writer.font = await writer.doc.embedFont(StandardFonts.Helvetica);
		writer.bold = await writer.doc.embedFont(StandardFonts.HelveticaBold);
		writer.doc.setTitle(clean(options.title));
		writer.doc.setCreator('Guardwheel');
		writer.doc.setProducer('Guardwheel (pdf-lib)');
		writer.newPage();
		return writer;
	}

	get width(): number {
		return this.size[0] - this.margin * 2;
	}

	get bottom(): number {
		return this.margin + 24;
	}

	newPage(): void {
		this.page = this.doc.addPage(this.size);
		this.y = this.size[1] - this.margin;
		// Running header.
		const p = this.page;
		p.drawRectangle({ x: 0, y: this.size[1] - 6, width: this.size[0], height: 6, color: INK });
		if (this.doc.getPageCount() > 1) {
			p.drawText(clean(this.title), {
				x: this.margin,
				y: this.size[1] - 30,
				size: 8,
				font: this.font,
				color: MUTED
			});
			this.y = this.size[1] - this.margin - 6;
		}
	}

	ensure(height: number): void {
		if (this.y - height < this.bottom) this.newPage();
	}

	space(points: number): void {
		this.y -= points;
	}

	textWidth(text: string, size: number, bold = false): number {
		return (bold ? this.bold : this.font).widthOfTextAtSize(clean(text), size);
	}

	wrap(text: string, size: number, width: number, bold = false): string[] {
		const font = bold ? this.bold : this.font;
		const lines: string[] = [];
		for (const paragraph of clean(text).split('\n')) {
			const words = paragraph.split(/\s+/).filter(Boolean);
			let line = '';
			for (const word of words) {
				const candidate = line ? `${line} ${word}` : word;
				if (font.widthOfTextAtSize(candidate, size) <= width) {
					line = candidate;
					continue;
				}
				if (line) lines.push(line);
				// Hard-break words longer than the column.
				let rest = word;
				while (font.widthOfTextAtSize(rest, size) > width && rest.length > 1) {
					let cut = rest.length - 1;
					while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), size) > width) cut--;
					lines.push(rest.slice(0, cut));
					rest = rest.slice(cut);
				}
				line = rest;
			}
			lines.push(line);
		}
		return lines;
	}

	text(
		text: string,
		options: {
			size?: number;
			bold?: boolean;
			color?: Color;
			x?: number;
			width?: number;
			lineGap?: number;
		} = {}
	): void {
		const size = options.size ?? 10;
		const width = options.width ?? this.width;
		const x = options.x ?? this.margin;
		const leading = size * (options.lineGap ?? 1.38);
		for (const line of this.wrap(text, size, width, options.bold)) {
			this.ensure(leading);
			this.page.drawText(line, {
				x,
				y: this.y - size,
				size,
				font: options.bold ? this.bold : this.font,
				color: options.color ?? INK
			});
			this.y -= leading;
		}
	}

	heading(text: string, level: 1 | 2 | 3 = 2): void {
		const size = level === 1 ? 20 : level === 2 ? 13.5 : 11;
		const before = level === 1 ? 0 : level === 2 ? 16 : 10;
		this.ensure(before + size * 3);
		this.y -= before;
		if (level === 2) {
			this.page.drawRectangle({
				x: this.margin,
				y: this.y - size - 1,
				width: 3,
				height: size + 2,
				color: RED
			});
			this.text(text, { size, bold: true, x: this.margin + 10, width: this.width - 10 });
		} else {
			this.text(text, { size, bold: true });
		}
		this.y -= level === 1 ? 4 : 2;
	}

	paragraph(text: string, size = 10): void {
		this.text(text, { size, color: INK2 });
		this.y -= 5;
	}

	bullets(items: string[], size = 10): void {
		for (const item of items) {
			const lines = this.wrap(item, size, this.width - 16);
			this.ensure(size * 1.4);
			this.page.drawCircle({
				x: this.margin + 4,
				y: this.y - size * 0.62,
				size: 1.7,
				color: WATER
			});
			this.text(lines.join(' '), {
				size,
				x: this.margin + 14,
				width: this.width - 16,
				color: INK2
			});
			this.y -= 2;
		}
		this.y -= 3;
	}

	numbered(items: string[], size = 10): void {
		items.forEach((item, i) => {
			const label = `${i + 1}.`;
			this.ensure(size * 1.4);
			this.page.drawText(label, {
				x: this.margin + 2,
				y: this.y - size,
				size,
				font: this.bold,
				color: INK
			});
			this.text(item, { size, x: this.margin + 18, width: this.width - 20, color: INK2 });
			this.y -= 1;
		});
		this.y -= 4;
	}

	keyValues(rows: [string, string][], size = 10): void {
		const keyWidth = Math.max(...rows.map(([k]) => this.textWidth(k, size, true))) + 14;
		for (const [key, value] of rows) {
			const lines = this.wrap(value, size, this.width - keyWidth);
			this.ensure(lines.length * size * 1.38);
			const top = this.y;
			this.page.drawText(clean(key), {
				x: this.margin,
				y: top - size,
				size,
				font: this.bold,
				color: MUTED
			});
			this.text(value, { size, x: this.margin + keyWidth, width: this.width - keyWidth });
			this.y = Math.min(this.y, top - size * 1.38);
		}
		this.y -= 4;
	}

	table(
		columns: Column[],
		rows: CellInput[][],
		options: { size?: number; zebra?: boolean } = {}
	): void {
		const size = options.size ?? 9;
		const pad = 5;
		const total = columns.reduce((s, c) => s + c.width, 0);
		const widths = columns.map((c) => (c.width / total) * this.width);
		const leading = size * 1.3;

		const drawHeader = () => {
			const lines = columns.map((c, i) =>
				this.wrap(c.header, size - 0.5, widths[i] - pad * 2, true)
			);
			const h = Math.max(...lines.map((l) => l.length)) * leading + pad * 2;
			this.ensure(h + leading + pad * 2);
			this.page.drawRectangle({
				x: this.margin,
				y: this.y - h,
				width: this.width,
				height: h,
				color: INK
			});
			let x = this.margin;
			columns.forEach((c, i) => {
				lines[i].forEach((line, k) => {
					this.page.drawText(line, {
						x: x + pad,
						y: this.y - pad - (k + 1) * leading + 2.5,
						size: size - 0.5,
						font: this.bold,
						color: WHITE
					});
				});
				x += widths[i];
			});
			this.y -= h;
		};

		drawHeader();
		rows.forEach((row, r) => {
			const cells = row.map((c) => (typeof c === 'string' ? { text: c } : c));
			const lines = cells.map((c, i) => this.wrap(c.text, size, widths[i] - pad * 2, c.bold));
			const h = Math.max(1, ...lines.map((l) => l.length)) * leading + pad * 2 - 2;
			if (this.y - h < this.bottom) {
				this.newPage();
				drawHeader();
			}
			if (options.zebra !== false && r % 2 === 1) {
				this.page.drawRectangle({
					x: this.margin,
					y: this.y - h,
					width: this.width,
					height: h,
					color: ZEBRA
				});
			}
			let x = this.margin;
			cells.forEach((cell, i) => {
				if (cell.fill) {
					this.page.drawRectangle({
						x: x + 1,
						y: this.y - h + 1,
						width: widths[i] - 2,
						height: h - 2,
						color: hex(cell.fill)
					});
				}
				lines[i].forEach((line, k) => {
					const font = cell.bold ? this.bold : this.font;
					const w = font.widthOfTextAtSize(line, size);
					const align = columns[i].align ?? 'left';
					const tx =
						align === 'right'
							? x + widths[i] - pad - w
							: align === 'center'
								? x + (widths[i] - w) / 2
								: x + pad;
					this.page.drawText(line, {
						x: tx,
						y: this.y - pad - (k + 1) * leading + 3,
						size,
						font,
						color: cell.color ? hex(cell.color) : INK
					});
				});
				x += widths[i];
			});
			this.page.drawLine({
				start: { x: this.margin, y: this.y - h },
				end: { x: this.margin + this.width, y: this.y - h },
				thickness: 0.5,
				color: LINE
			});
			this.y -= h;
		});
		this.y -= 10;
	}

	/** Vector drawing of the facility, scaled to the content width. */
	facility(facility: Facility, maxHeight = 300): void {
		const pad = 1.5;
		const fw = facility.width + pad * 2;
		const fh = facility.height + pad * 2;
		const scale = Math.min(this.width / fw, maxHeight / fh);
		const w = fw * scale;
		const h = fh * scale;
		this.ensure(h + 12);
		const left = this.margin + (this.width - w) / 2;
		const top = this.y;
		const page = this.page;
		page.drawRectangle({
			x: left,
			y: top - h,
			width: w,
			height: h,
			color: hex('#eef3f5'),
			borderColor: LINE,
			borderWidth: 0.6
		});
		const ox = left + pad * scale;
		const oy = top - pad * scale;
		const fills: Record<string, string> = {
			pool: '#9ad9ee',
			deep: '#4fb0d0',
			shallow: '#cbeef8',
			feature: '#b5e5f2'
		};
		for (const shape of facility.shapes) {
			page.drawSvgPath(pointsToPath(shape.points, scale), {
				x: ox,
				y: oy,
				color: hex(fills[shape.kind] ?? fills.pool),
				borderColor: WHITE,
				borderWidth: 1.4
			});
		}
		facility.stands.forEach((stand, i) => {
			if (stand.zone.length >= 3) {
				page.drawSvgPath(pointsToPath(stand.zone, scale), {
					x: ox,
					y: oy,
					color: hex(standColor(i)),
					opacity: 0.16,
					borderColor: hex(standColor(i)),
					borderWidth: 0.9,
					borderDashArray: [3, 2]
				});
			}
		});
		for (const shape of facility.shapes) {
			const c = centroid(shape.points);
			const label = clean(shape.name);
			const size = 6.5;
			page.drawText(label, {
				x: ox + c.x * scale - this.font.widthOfTextAtSize(label, size) / 2,
				y: oy - c.y * scale - 2,
				size,
				font: this.bold,
				color: hex('#0a4a5f'),
				opacity: 0.7
			});
		}
		// Guard room.
		const br = facility.breakRoom;
		page.drawRectangle({
			x: ox + br.x * scale - 22,
			y: oy - br.y * scale - 6,
			width: 44,
			height: 12,
			color: WHITE,
			borderColor: LINE,
			borderWidth: 0.6
		});
		page.drawText('Guard room', {
			x: ox + br.x * scale - this.font.widthOfTextAtSize('Guard room', 6) / 2,
			y: oy - br.y * scale - 2,
			size: 6,
			font: this.font,
			color: INK2
		});
		facility.stands.forEach((stand, i) => {
			const cx = ox + stand.pos.x * scale;
			const cy = oy - stand.pos.y * scale;
			page.drawCircle({
				x: cx,
				y: cy,
				size: 7.5,
				color: hex(standColor(i)),
				borderColor: WHITE,
				borderWidth: 1.5
			});
			const code = clean(stand.code);
			page.drawText(code, {
				x: cx - this.bold.widthOfTextAtSize(code, 8) / 2,
				y: cy - 2.9,
				size: 8,
				font: this.bold,
				color: hex(standInk(i))
			});
			const name = clean(stand.name);
			page.drawText(name, {
				x: cx - this.bold.widthOfTextAtSize(name, 6.5) / 2,
				y: cy - 16,
				size: 6.5,
				font: this.bold,
				color: INK
			});
		});
		this.y -= h + 12;
	}

	logo(x: number, y: number, size: number): void {
		const g = ringGeometry(50, 50, 46, 26);
		const scale = size / 100;
		this.page.drawSvgPath(g.ring, { x, y, scale, color: RED });
		for (const band of g.bands) this.page.drawSvgPath(band, { x, y, scale, color: WHITE });
	}

	signatures(labels: string[]): void {
		this.ensure(60);
		this.y -= 26;
		const gap = 24;
		const w = (this.width - gap * (labels.length - 1)) / labels.length;
		labels.forEach((label, i) => {
			const x = this.margin + i * (w + gap);
			this.page.drawLine({
				start: { x, y: this.y },
				end: { x: x + w * 0.68, y: this.y },
				thickness: 0.7,
				color: INK2
			});
			this.page.drawLine({
				start: { x: x + w * 0.74, y: this.y },
				end: { x: x + w, y: this.y },
				thickness: 0.7,
				color: INK2
			});
			this.page.drawText(clean(label), {
				x,
				y: this.y - 11,
				size: 8,
				font: this.font,
				color: MUTED
			});
			this.page.drawText('Date', {
				x: x + w * 0.74,
				y: this.y - 11,
				size: 8,
				font: this.font,
				color: MUTED
			});
		});
		this.y -= 24;
	}

	async finish(): Promise<Uint8Array> {
		const pages = this.doc.getPages();
		pages.forEach((page, i) => {
			const label = clean(`${this.footer}   ·   Page ${i + 1} of ${pages.length}`);
			page.drawLine({
				start: { x: this.margin, y: this.margin - 6 },
				end: { x: this.size[0] - this.margin, y: this.margin - 6 },
				thickness: 0.5,
				color: LINE
			});
			page.drawText(label, {
				x: this.margin,
				y: this.margin - 20,
				size: 7.5,
				font: this.font,
				color: MUTED
			});
		});
		return this.doc.save();
	}
}
