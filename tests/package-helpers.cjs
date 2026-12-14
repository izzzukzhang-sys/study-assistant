'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const {tmpdir} = require('node:os');

const fixture = path.join(__dirname, 'fixtures/study-package/seminar');
const pdf = path.join(__dirname, 'fixtures/study-package/Seminar.pdf');

async function copyPackage(t, chapters = false) {
  const folder = await fs.mkdtemp(path.join(tmpdir(), 'desk-package-'));
  t.after(() => fs.rm(folder, {recursive:true, force:true}));
  await fs.cp(fixture, folder, {recursive:true});
  if (chapters) {
    const read = async file => JSON.parse(await fs.readFile(path.join(folder,file),'utf8'));
    const write = (file,value) => fs.writeFile(path.join(folder,file), JSON.stringify(value));
    const {reading, ...book} = await read('book.json');
    await write('book.json', {...book, chapters:['course']});
    await fs.mkdir(path.join(folder,'chapters'));
    await write('chapters/course.json', {
      id:'course', title:'Course', overview:'Explore changes in temperature.', provisional:true,
      readings:[reading, {id:'other', title:'More', overview:'Other topics.', provisional:true}]
    });
    await write('readings/other.json', {...await read('readings/discussion.json'), id:'other'});
  }
  return folder;
}

async function choosePackage(page, folder = fixture, source = pdf) {
  const open = page.locator('#open-package');
  if (!await open.isVisible()) await page.locator('#sidebar-toggle').click();
  await open.click();
  await page.locator('#package-folder').setInputFiles(folder);
  await page.locator('#package-pdf').setInputFiles(source);
  await page.locator('#package-submit').click();
}

module.exports = {fixture, pdf, copyPackage, choosePackage};
