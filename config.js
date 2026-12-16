/** @file Публичные адреса источников. При заданном API приложение использует серверный режим, иначе читает CSV. */

// Ссылка на опубликованный лист «Данные» (формат CSV). Чтобы сменить таблицу, поменяйте только эту строку.
// api: адрес веб-приложения Google Apps Script (после развёртывания backend/Code.gs). Пока пусто, сайт читает данные из csv.
window.CFG = { api: "https://script.google.com/macros/s/AKfycbxTHlmqBNBDjjkPnDCliKFxKEb91j5mKi8JaMM_wZXOPPKkO-IVnMpFdUUif_beK-7PZQ/exec", csv: "https://docs.google.com/spreadsheets/d/e/2PACX-1vQhioRdtYCJcPIq1kTNvUdrMhQYgI36VGZ7W1XvlKfRYaNwK-KK_VyT75JFpy7N93mTAJZcShdHn9Zz/pub?gid=936923757&single=true&output=csv" };
