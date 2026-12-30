// A minimal Word 97-2003 .doc with the given text, written from [MS-DOC] and [MS-CFB].
export function wordDoc(text) {
	const word = Buffer.alloc(4096), table = Buffer.alloc(4096);
	const at = 0x600, clx = 0x40;
	word.writeUInt16LE(0xa5ec, 0x00); // a Word file
	word.writeUInt16LE(0x00c1, 0x02); // Word 97
	word.writeUInt16LE(0x1000, 0x0a);
	word.writeUInt16LE(0x00bf, 0x0c);
	word.writeUInt16LE(0x000e, 0x20);
	word.writeUInt16LE(0x0016, 0x3e);
	word.writeUInt32LE(0x1000, 0x40);
	word.writeUInt32LE(text.length, 0x4c);
	word.writeUInt16LE(0x005d, 0x98);
	word.writeUInt32LE(clx, 0x9a + 33 * 8); // where the piece table is
	word.writeUInt32LE(21, 0x9a + 33 * 8 + 4);
	word.write(text, at, "latin1");
	table[clx] = 2;
	table.writeUInt32LE(16, clx + 1);
	table.writeUInt32LE(text.length, clx + 9);
	table.writeUInt32LE(((2 * at) | 0x40000000) >>> 0, clx + 15);

	// The compound file: header, FAT, directory, then the two streams of 8 sectors each.
	const header = Buffer.alloc(512, 0), fat = Buffer.alloc(512, 0xff), directory = Buffer.alloc(512);
	Buffer.from("d0cf11e0a1b11ae1", "hex").copy(header);
	header.writeUInt16LE(0x3e, 24); header.writeUInt16LE(3, 26); header.writeUInt16LE(0xfffe, 28);
	header.writeUInt16LE(9, 30); header.writeUInt16LE(6, 32);
	header.writeUInt32LE(1, 44); header.writeUInt32LE(1, 48); header.writeUInt32LE(4096, 56);
	header.writeUInt32LE(0xfffffffe, 60); header.writeUInt32LE(0xfffffffe, 68);
	header.fill(0xff, 76); header.writeUInt32LE(0, 76);
	fat.writeUInt32LE(0xfffffffd, 0); fat.writeUInt32LE(0xfffffffe, 4);
	for (let sector = 2; sector < 18; sector++) fat.writeUInt32LE(sector === 9 || sector === 17 ? 0xfffffffe : sector + 1, sector * 4);
	const entry = (i, name, type, { left = 0xffffffff, child = 0xffffffff, start = 0xfffffffe, size = 0 } = {}) => {
		const o = i * 128;
		directory.write(name, o, "utf16le");
		directory.writeUInt16LE(name ? (name.length + 1) * 2 : 0, o + 64);
		directory[o + 66] = type; directory[o + 67] = 1;
		directory.writeUInt32LE(left, o + 68); directory.writeUInt32LE(0xffffffff, o + 72); directory.writeUInt32LE(child, o + 76);
		directory.writeUInt32LE(start, o + 116); directory.writeUInt32LE(size, o + 120);
	};
	entry(0, "Root Entry", 5, { child: 1 });
	entry(1, "WordDocument", 2, { left: 2, start: 2, size: 4096 });
	entry(2, "0Table", 2, { start: 10, size: 4096 });
	entry(3, "", 0);
	return Buffer.concat([header, fat, directory, word, table]);
}
