import sys, time, requests, threading, webbrowser, os
import subprocess as subp
from platform import python_version
from multiprocessing.pool import ThreadPool

from PyQt5 import QtGui, QtWidgets
from PyQt5.QtWidgets import (
	QApplication, QMainWindow, QDialog, QMessageBox, QFileDialog
)
from PyQt5.QtCore import Qt, QEvent, QFile, QObject, QThread, QSize, pyqtSignal, qInstallMessageHandler

os.environ["QT_LOGGING_RULES"] = "*.warning=false"

def qt_message_handler(mode, context, message):
	if "libpng warning" in message or "iCCP" in message:
		return

qInstallMessageHandler(qt_message_handler)
from PyQt5.uic import loadUi

from UI.AnimeListWidget import Ui_AnimeIndo
from UI.AnimeInfoWidget import Ui_Dialog as Ui_AnimeInfo
from UI.About import Ui_Dialog as Ui_About
from UI.Settings import Ui_Dialog as Ui_Settings
from UI.Streaming import Ui_Form as Ui_Streaming

from API.anime4k import downloadAnime4K, writeLowA4K, writeHighA4K, uninstallA4kdir
from API.nartodrama import *
from API.extractor.zdl import zdl
from API.extractor.krakenfiles import getStream
from utils.database import loadSettings, saveSettings, saveDataAnime, getSavedAnime, getSavedAnimeList, deleteDataAnime, saveHistoryAnime, getHistoryAnime, getHistoryAnimeList
from utils.opendialog import OpenDialogApp
from utils.utils import remove_first_end_spaces, make_rounded, make_rounded_res, svg_color, checkMpvWorking, isWindows, setPresetMPV, get_mpv_cmd

DEBUG = False
APP_STATE = 1
settings = loadSettings()
if http := settings.get("http_proxy"):
	os.environ["http_proxy"] = str(http)
if https := settings.get("https_proxy"):
	os.environ["https_proxy"] = str(https)


def printd(msg):
	if DEBUG:
		print(msg)


def fetch_image_bytes(url):
	"""Safely fetch image bytes without raising uncaught exceptions."""
	if not url or not isinstance(url, str) or not url.startswith('http'):
		return b''
	try:
		r = requests.get(url, headers={'User-Agent': 'Mozilla/5.0'}, timeout=6)
		if r.status_code == 200:
			return r.content
	except Exception as e:
		printd(f"Image fetch error for {url}: {e}")
	return b''


class MainWindow(QMainWindow, Ui_AnimeIndo):
	def __init__(self, parent=None):
		super().__init__(parent)
		self.setupUi(self)
		self.setWindowTitle("DracinIndo - Streaming Short Drama & Series")

		animated_spinner = QtGui.QMovie(":/animation/resources/ripple.gif")
		self.loadingAnim.setMovie(animated_spinner)
		animated_spinner.start()

		self.AnimeList.verticalScrollBar().setSingleStep(30)
		self.historyAnimeList.verticalScrollBar().setSingleStep(30)
		self.savedAnimeList.verticalScrollBar().setSingleStep(30)
		self.genreAnimeList.verticalScrollBar().setSingleStep(30)

		t = threading.Thread(target=self.getLatestThread)
		t.start()
		self.AnimeList.doubleClicked.connect(lambda: self.info(self.AnimeList))
		self.historyAnimeList.doubleClicked.connect(lambda: self.info(self.historyAnimeList))
		self.savedAnimeList.doubleClicked.connect(lambda: self.info(self.savedAnimeList))
		self.genreAnimeList.doubleClicked.connect(lambda: self.info(self.genreAnimeList))

		# Jadwal
		self.seninList.doubleClicked.connect(lambda: self.info(self.seninList))
		self.selasaList.doubleClicked.connect(lambda: self.info(self.selasaList))
		self.rabuList.doubleClicked.connect(lambda: self.info(self.rabuList))
		self.kamisList.doubleClicked.connect(lambda: self.info(self.kamisList))
		self.jumatList.doubleClicked.connect(lambda: self.info(self.jumatList))
		self.sabtuList.doubleClicked.connect(lambda: self.info(self.sabtuList))
		self.mingguList.doubleClicked.connect(lambda: self.info(self.mingguList))
		
		# Menu bar
		self.latestBtn.clicked.connect(self.latestBtnAct)
		self.jadwalBtn.clicked.connect(self.jadwalBtnAct)
		self.genreBtn.clicked.connect(self.genreBtnAct)
		self.historyBtn.clicked.connect(self.historyBtnAct)
		self.savedBtn.clicked.connect(self.savedBtnAct)
		self.settingsBtn.clicked.connect(self.settings)

		# Others
		self.genreTabData.currentChanged.connect(lambda: self.fetchGenre(self.genreTabData.currentIndex()))
		self.searchBar.returnPressed.connect(lambda: self.search(self.searchBar, self.AnimeList))
		self.titleTab.clicked.connect(self.getLatest)

		stream = QFile(":/images/resources/ayra.jpg")
		if stream.open(QFile.ReadOnly):
			profilePic = stream.readAll()
			stream.close()
			self.profilePic.setPixmap(make_rounded_res(profilePic, is_bytes=True))

		# Scroll listener
		self.AnimeList.installEventFilter(self)
		self.genreAnimeList.installEventFilter(self)
		self.genreTabData.tabBar().installEventFilter(self)

		self.fetchGenreList()

	def eventFilter(self, obj, event):
		# Main list pages
		if obj is self.AnimeList and event.type() == QEvent.Wheel:
			if self.AnimeList.verticalScrollBar().value() == self.AnimeList.verticalScrollBar().maximum() and not self.loadingAnim.isVisible() and self.AnimeList.whatsThis() and int(self.AnimeList.whatsThis()):
				self.loadingAnim.setHidden(False)
				t = threading.Thread(target=self.getLatestThread, args=(int(self.AnimeList.whatsThis())+1,))
				t.start()

		# Genre categories
		if obj is self.genreTabData.tabBar() and event.type() == QEvent.Wheel:
			self.scrollArea_2.horizontalScrollBar().setValue(self.scrollArea_2.horizontalScrollBar().value() + -event.angleDelta().y())
			return True

		# Genre pages
		if obj is self.genreAnimeList and event.type() == QEvent.Wheel:
			if self.genreAnimeList.verticalScrollBar().value() == self.genreAnimeList.verticalScrollBar().maximum() and not self.loadingAnim.isVisible():
				self.loadingAnim.setHidden(False)
				t = threading.Thread(target=self.fetchGenreThread, args=(self.genreTabData.currentIndex(), True,))
				t.start()
		return super(MainWindow, self).eventFilter(obj, event)

	def disableMenuBg(self):
		self.latestActive.setStyleSheet("background-color: #00000000;border-radius: 12px;")
		self.jadwalActive.setStyleSheet("background-color: #00000000;border-radius: 12px;")
		self.genreActive.setStyleSheet("background-color: #00000000;border-radius: 12px;")
		self.historyActive.setStyleSheet("background-color: #00000000;border-radius: 12px;")
		self.savedActive.setStyleSheet("background-color: #00000000;border-radius: 12px;")

	def latestBtnAct(self):
		self.disableMenuBg()
		self.latestActive.setStyleSheet("background-color: #D2E5F4;border-radius: 12px;")
		self.tabWidget.setCurrentIndex(0)

	def jadwalBtnAct(self):
		self.disableMenuBg()
		self.jadwalActive.setStyleSheet("background-color: #D2E5F4;border-radius: 12px;")
		self.tabWidget.setCurrentIndex(1)

	def genreBtnAct(self):
		self.disableMenuBg()
		self.genreActive.setStyleSheet("background-color: #D2E5F4;border-radius: 12px;")
		self.tabWidget.setCurrentIndex(2)

	def historyBtnAct(self):
		self.loadingAnim.setHidden(False)
		self.disableMenuBg()
		self.historyActive.setStyleSheet("background-color: #D2E5F4;border-radius: 12px;")
		self.tabWidget.setCurrentIndex(3)

		t = threading.Thread(target=self.historyBtnThread)
		t.start()

	def savedBtnAct(self):
		self.loadingAnim.setHidden(False)
		self.disableMenuBg()
		self.savedActive.setStyleSheet("background-color: #D2E5F4;border-radius: 12px;")
		self.tabWidget.setCurrentIndex(4)

		t = threading.Thread(target=self.savedBtnThread)
		t.start()

	def savedBtnThread(self):
		self.savedAnimeList.clear()
		settings = loadSettings()
		counter = 0
		if settings.get('slow_mode') and eval(settings['slow_mode']):
			self.loadingAnim.setHidden(True)
			d = getSavedAnimeList()
			[d.pop("eps") for d in d if 'eps' in d]
			self.savedAnimeList.clear()
			for r in d:
				if counter != self.savedAnimeList.count():
					break
				anime, _ = self.addThumbMultiThread(r)
				self.savedAnimeList.addItem(anime)
				counter += 1
		else:
			d = getSavedAnimeList()
			[d.pop("eps") for d in d if 'eps' in d]
			results = ThreadPool(16).map(self.addThumbMultiThread, d)
			self.loadingAnim.setHidden(True)
			for r, _ in results:
				self.savedAnimeList.addItem(r)

	def historyBtnThread(self):
		self.historyAnimeList.clear()
		settings = loadSettings()
		counter = 0
		if settings.get('slow_mode') and eval(settings['slow_mode']):
			self.loadingAnim.setHidden(True)
			history = getHistoryAnimeList()
			[history.pop("eps") for history in history if 'eps' in history]
			self.historyAnimeList.clear()
			for r in history:
				if counter != self.historyAnimeList.count():
					break
				anime, _ = self.addThumbMultiThread(r)
				self.historyAnimeList.addItem(anime)
				counter += 1
		else:
			history = getHistoryAnimeList()
			[history.pop("eps") for history in history if 'eps' in history]
			results = ThreadPool(16).map(self.addThumbMultiThread, history)
			self.loadingAnim.setHidden(True)
			for r, _ in results:
				self.historyAnimeList.addItem(r)

	def fetchGenre(self, genre):
		t = threading.Thread(target=self.fetchGenreThread, args=(genre,))
		t.start()

	def fetchGenreList(self):
		self.genreTabData.clear()
		try:
			genres = getGenreList()
		except Exception as err:
			print("Failed to fetch genre list: " + str(err))
			return
		for g in genres:
			tab = QtWidgets.QWidget()
			tab.setWhatsThis(genres[g])
			self.genreTabData.addTab(tab, g)

	def fetchGenreThread(self, genre, next_page=False):
		self.loadingAnim.setHidden(False)
		genre_value = self.genreTabData.currentWidget()
		if genre_value:
			path_page = genre_value.whatsThis()
			if next_page:
				page = 1
				if "/page/" in path_page:
					try:
						page = int(path_page.split("/page/")[1].replace("/", ""))
					except ValueError:
						page = 1
				path_page = f"{path_page.split('/page/')[0]}/page/{page+1}/"
				self.genreTabData.currentWidget().setWhatsThis(path_page)
			else:
				self.genreAnimeList.clear()
			printd("Fetching: " + path_page)

			genres = getGenreAnime(path_page)
			settings = loadSettings()
			counter = self.genreAnimeList.count()
			if settings.get('slow_mode') and eval(settings['slow_mode']):
				if not next_page:
					self.genreAnimeList.clear()
				for r in genres:
					if counter != self.genreAnimeList.count():
						break
					anime, _ = self.addThumbMultiThread(r)
					self.genreAnimeList.addItem(anime)
					counter += 1
				self.loadingAnim.setHidden(True)
			else:
				results = ThreadPool(16).map(self.addThumbMultiThread, genres)
				self.loadingAnim.setHidden(True)
				for r, _ in results:
					self.genreAnimeList.addItem(r)

	def getLatest(self):
		t = threading.Thread(target=self.getLatestThread)
		t.start()

	def getLatestThread(self, page=1):
		if page == 1:
			self.loadingAnim.setHidden(False)
			self.AnimeList.clear()
		settings = loadSettings()
		counter = self.AnimeList.count()
		if settings.get('slow_mode') and eval(settings['slow_mode']):
			ongoing = getOngoing(page)
			if page == 1:
				self.AnimeList.clear()
			for r in ongoing:
				if counter != self.AnimeList.count():
					break
				anime, rawImg = self.addThumbMultiThread(r)
				self.AnimeList.addItem(anime)
				t = threading.Thread(target=self.addJadwalList, args=(r, rawImg,))
				t.start()
				counter += 1
			self.loadingAnim.setHidden(True)
		else:
			ongoing = getOngoing(page)
			results = ThreadPool(16).map(self.addThumbMultiThread, ongoing)
			self.loadingAnim.setHidden(True)
			for r, rawImg in results:
				self.AnimeList.addItem(r)
				t = threading.Thread(target=self.addJadwalList, args=(r, rawImg,))
				t.start()
		if page:
			if not ongoing:
				page = 0
			self.AnimeList.setWhatsThis(str(page))

	def addThumbThread(self, data):
		anime = QtWidgets.QListWidgetItem()
		anime.setText(data['title'])
		rawImg = fetch_image_bytes(data.get('img', ''))
		imageData = make_rounded(rawImg, eps=data['eps'] if data.get('eps') else None)
		anime.setIcon(QtGui.QIcon(imageData))
		anime.setStatusTip(data['url'])
		anime.setWhatsThis(str(data))
		font = QtGui.QFont()
		font.setFamily("Segoe UI")
		anime.setFont(font)
		return anime

	def addThumbMultiThread(self, data, raw_image=None):
		anime = QtWidgets.QListWidgetItem()
		anime.setText(data['title'])
		rawImg = raw_image if raw_image is not None else fetch_image_bytes(data.get('img', ''))
		imageData = make_rounded(rawImg, eps=data['eps'] if data.get('eps') else None)
		anime.setIcon(QtGui.QIcon(imageData))
		anime.setStatusTip(data['url'])
		anime.setWhatsThis(str(data))
		font = QtGui.QFont()
		font.setFamily("Segoe UI")
		anime.setFont(font)
		return anime, rawImg

	def addJadwalList(self, widget, rawImg):
		if type(widget) == dict:
			data = widget
		else:
			try:
				data = eval(widget.whatsThis())
			except Exception:
				return
		hari = data.get('hari', '')
		if hari.lower() == "senin":
			anime, _ = self.addThumbMultiThread(data, raw_image=rawImg)
			self.seninList.addItem(anime)
			self.seninList.setMinimumSize(QSize(0, 195*(1+int(self.seninList.count()/5))))
		elif hari.lower() == "selasa":
			anime, _ = self.addThumbMultiThread(data, raw_image=rawImg)
			self.selasaList.addItem(anime)
			self.selasaList.setMinimumSize(QSize(0, 195*(1+int(self.selasaList.count()/5))))
		elif hari.lower() == "rabu":
			anime, _ = self.addThumbMultiThread(data, raw_image=rawImg)
			self.rabuList.addItem(anime)
			self.rabuList.setMinimumSize(QSize(0, 195*(1+int(self.rabuList.count()/5))))
		elif hari.lower() == "kamis":
			anime, _ = self.addThumbMultiThread(data, raw_image=rawImg)
			self.kamisList.addItem(anime)
			self.kamisList.setMinimumSize(QSize(0, 195*(1+int(self.kamisList.count()/5))))
		elif hari.lower() == "jumat":
			anime, _ = self.addThumbMultiThread(data, raw_image=rawImg)
			self.jumatList.addItem(anime)
			self.jumatList.setMinimumSize(QSize(0, 195*(1+int(self.jumatList.count()/5))))
		elif hari.lower() == "sabtu":
			anime, _ = self.addThumbMultiThread(data, raw_image=rawImg)
			self.sabtuList.addItem(anime)
			self.sabtuList.setMinimumSize(QSize(0, 195*(1+int(self.sabtuList.count()/5))))
		elif hari.lower() == "minggu":
			anime, _ = self.addThumbMultiThread(data, raw_image=rawImg)
			self.mingguList.addItem(anime)
			self.mingguList.setMinimumSize(QSize(0, 195*(1+int(self.mingguList.count()/5))))

	def info(self, signalType):
		if not signalType.currentItem():
			return
		d = signalType.currentItem().statusTip()
		strd = signalType.currentItem().whatsThis()
		dialog = AnimeInfo(self)
		dialog.setWindowModality(Qt.ApplicationModal)
		dialog.show()
		t = threading.Thread(target=dialog.loadURL, args=(d, strd,))
		t.start()

	def infoS(self):
		if not self.AnimeList_Search.currentItem():
			return
		d = self.AnimeList_Search.currentItem().statusTip()
		strd = self.AnimeList.currentItem().whatsThis() if self.AnimeList.currentItem() else None
		dialog = AnimeInfo(self)
		dialog.setWindowModality(Qt.ApplicationModal)
		dialog.show()
		t = threading.Thread(target=dialog.loadURL, args=(d, strd,))
		t.start()

	def search(self, signalType, listData):
		title = signalType.text()

		self.loadingAnim.setHidden(False)
		t = threading.Thread(target=self.searchThread, args=(title, listData,))
		t.start()

	def searchThread(self, title, listData):
		listData.clear()
		settings = loadSettings()
		counter = 0
		if settings.get('slow_mode') and eval(settings['slow_mode']):
			self.loadingAnim.setHidden(True)
			lists = searchAnime(title)
			self.AnimeList.clear()
			for r in lists:
				if counter != self.AnimeList.count():
					break
				anime, _ = self.addThumbMultiThread(r)
				counter += 1
				self.AnimeList.addItem(anime)
		else:
			lists = searchAnime(title)
			results = ThreadPool(16).map(self.addThumbMultiThread, lists)
			self.loadingAnim.setHidden(True)
			for r, _ in results:
				listData.addItem(r)

	def about(self):
		dialog = About(self)
		dialog.setWindowModality(Qt.ApplicationModal)
		dialog.show()

	def settings(self):
		dialog = Settings(self)
		dialog.setWindowModality(Qt.ApplicationModal)
		dialog.show()

	def closeEvent(self, event):
		global APP_STATE
		APP_STATE = 0


class AnimeInfo(QDialog, Ui_AnimeInfo):
	play_next_signal = pyqtSignal(int)
	mpv_finished_signal = pyqtSignal(int, int)
	stream_ready_signal = pyqtSignal(str, str)

	def __init__(self, parent=None):
		super().__init__(parent)
		self.setupUi(self)
		self.setWindowTitle("Detail Drama - DracinIndo")

		self.current_stream_dialog = None
		self.play_next_signal.connect(self.playNextEpisode)
		self.mpv_finished_signal.connect(self.onMpvFinished)
		self.stream_ready_signal.connect(self.onStreamReady)
		self.AnimeEps.itemClicked.connect(self.getQuality)
		self.StreamingBtn.clicked.connect(self.doStreaming)
		self.DownloadBtn.clicked.connect(self.doDownload)

		self.firstQuality.clicked.connect(self.checkDownload1)
		self.secondQuality.clicked.connect(self.checkDownload2)
		self.thirdQuality.clicked.connect(self.checkDownload3)
		self.fourthQuality.clicked.connect(self.checkDownload4)

		self.recommendList.doubleClicked.connect(self.reInfo)
		self.saveThis.clicked.connect(self.saveAnime)

	def loadURL(self, urlData, strdata=None):
		printd("Fetching: " + urlData)
		data = getEpisodes(urlData)

		dataTitle = remove_first_end_spaces(data['title'].lower().replace("subtitle indonesia", "").title())
		if not strdata:
			strdata = str({'title': dataTitle, 'url': urlData, 'img': data.get('cover', '')})
		self.setStatusTip(str(strdata))

		# Safe image fetching with fallback
		rawCover = fetch_image_bytes(data.get('cover', ''))
		imageData = make_rounded(rawCover)
		self.AnimeTitle.setText(dataTitle)
		self.AnimeCover.setPixmap(imageData)
		self.AnimeSinopsis.setText(data['sinopsis'] if data['sinopsis'] else "Tidak ada sinopsis...")

		if urlData in getSavedAnime():
			self.saveThis.setIcon(QtGui.QIcon(":/icons/resources/bookmark.svg"))
			self.saveThis.setStyleSheet("padding: 12px 8px;\nposition: absolute;\nborder: 1px solid rgba(45, 45, 45, 0.8);\nborder-radius: 4px;\ncolor: #000;\nbackground: #fff;")
		else:
			self.saveThis.setIcon(QtGui.QIcon(":/icons/resources/bookmark_outline.svg"))
			self.saveThis.setStyleSheet("padding: 12px 8px;\nposition: absolute;\nborder: 1px solid rgba(45, 45, 45, 0.3);\nborder-radius: 4px;\ncolor: #000;\nbackground: #fff;")
		self.saveThis.setStatusTip(str(strdata))

		# Parse info
		skor = 4
		if data.get('info'):
			for infoData in data['info'].split("\n"):
				if "studio" in infoData.lower() and ":" in infoData:
					self.infoStudio.setText(remove_first_end_spaces(infoData.split(":")[1]))
				if "genre" in infoData.lower() and ":" in infoData:
					self.infoGenre.setText(remove_first_end_spaces(infoData.split(":")[1]))
				if "status" in infoData.lower() and ":" in infoData:
					self.infoStatus.setText(remove_first_end_spaces(infoData.split(":")[1]))
				if "durasi" in infoData.lower() and ":" in infoData:
					self.infoType.setText(remove_first_end_spaces(infoData.split(":")[1]))

		self.setWindowTitle(f"{dataTitle} - DracinIndo")

		# Parse episodes
		self.AnimeEps.clear()
		history = getHistoryAnime(urlData)
		totalEps = len(data['episodes'])
		for item in data['episodes']:
			eps_title = item['title']
			if item['url'] in history:
				eps_title = "√ " + eps_title

			eps = QtWidgets.QListWidgetItem()
			eps.setText(eps_title)
			eps.setStatusTip(item['url'])
			self.AnimeEps.addItem(eps)

		self.totalEpisode.setText(f"{totalEps} Episodes")

		self.recommendList.clear()
		settings = loadSettings()
		counter = 0
		if settings.get('slow_mode') and eval(settings['slow_mode']):
			for r in data['recommend']:
				if counter != self.recommendList.count():
					break
				anime = self.setRecommendedList(r)
				counter += 1
				self.recommendList.addItem(anime)
		else:
			results = ThreadPool(5).map(self.setRecommendedList, data['recommend'])
			for r in results:
				self.recommendList.addItem(r)

		self.AnimeEps.setEnabled(True)

	def setRecommendedList(self, item):
		eps = QtWidgets.QListWidgetItem()
		aniTitle = item.get('title', '')
		if len(aniTitle) >= 11:
			aniTitle = aniTitle[:12] + "..."
		eps.setText(aniTitle)
		eps.setStatusTip(item.get('url', ''))
		rawImg = fetch_image_bytes(item.get('cover', ''))
		imageData = make_rounded(rawImg)
		eps.setIcon(QtGui.QIcon(imageData))
		return eps

	def reInfo(self):
		if not self.recommendList.currentItem():
			return
		d = self.recommendList.currentItem().statusTip()
		self.close()
		dialog = AnimeInfo(self)
		dialog.setWindowModality(Qt.ApplicationModal)
		dialog.show()
		t = threading.Thread(target=dialog.loadURL, args=(d,))
		t.start()

	def getQuality(self, data):
		t = threading.Thread(target=self.getQualityThread, args=(data,))
		t.start()

	def checkDownload1(self):
		if self.firstQuality.styleSheet().split("background: ")[1].split(";")[0] != "#FFF":
			self.greyAllQ()
			self.firstQuality.setStyleSheet("position: absolute;background: #2D2D2D;border-radius: 8px;text-align: center;color: #fff;")

		if self.firstQuality.statusTip():
			self.StreamingBtn.setEnabled(True)
			self.StreamingBtn.setStyleSheet("padding: 12px 8px;position: absolute;background: #E84545;border-radius: 4px;color: #FFFFFF;")
		else:
			self.StreamingBtn.setDisabled(True)
			self.StreamingBtn.setStyleSheet("padding: 12px 8px;position: absolute;background: #2D2D2D;border-radius: 4px;color: #FFFFFF;")
	
	def checkDownload2(self):
		if self.secondQuality.styleSheet().split("background: ")[1].split(";")[0] != "#FFF":
			self.greyAllQ()
			self.secondQuality.setStyleSheet("position: absolute;background: #2D2D2D;border-radius: 8px;text-align: center;color: #fff;")

		if self.secondQuality.statusTip():
			self.StreamingBtn.setEnabled(True)
			self.StreamingBtn.setStyleSheet("padding: 12px 8px;position: absolute;background: #E84545;border-radius: 4px;color: #FFFFFF;")
		else:
			self.StreamingBtn.setDisabled(True)
			self.StreamingBtn.setStyleSheet("padding: 12px 8px;position: absolute;background: #2D2D2D;border-radius: 4px;color: #FFFFFF;")
		
	def checkDownload3(self):
		if self.thirdQuality.styleSheet().split("background: ")[1].split(";")[0] != "#FFF":
			self.greyAllQ()
			self.thirdQuality.setStyleSheet("position: absolute;background: #2D2D2D;border-radius: 8px;text-align: center;color: #fff;")

		if self.thirdQuality.statusTip():
			self.StreamingBtn.setEnabled(True)
			self.StreamingBtn.setStyleSheet("padding: 12px 8px;position: absolute;background: #E84545;border-radius: 4px;color: #FFFFFF;")
		else:
			self.StreamingBtn.setDisabled(True)
			self.StreamingBtn.setStyleSheet("padding: 12px 8px;position: absolute;background: #2D2D2D;border-radius: 4px;color: #FFFFFF;")
	
	def checkDownload4(self):
		if self.fourthQuality.styleSheet().split("background: ")[1].split(";")[0] != "#FFF":
			self.greyAllQ()
			self.fourthQuality.setStyleSheet("position: absolute;background: #2D2D2D;border-radius: 8px;text-align: center;color: #fff;")

		if self.fourthQuality.statusTip():
			self.StreamingBtn.setEnabled(True)
			self.StreamingBtn.setStyleSheet("padding: 12px 8px;position: absolute;background: #E84545;border-radius: 4px;color: #FFFFFF;")
		else:
			self.StreamingBtn.setDisabled(True)
			self.StreamingBtn.setStyleSheet("padding: 12px 8px;position: absolute;background: #2D2D2D;border-radius: 4px;color: #FFFFFF;")

	def greyAllQ(self):
		if self.firstQuality.styleSheet().split("background: ")[1].split(";")[0] != "#FFF":
			self.firstQuality.setStyleSheet("position: absolute;background: #F4F4F4;border-radius: 8px;text-align: center;color: #333;")
		if self.secondQuality.styleSheet().split("background: ")[1].split(";")[0] != "#FFF":
			self.secondQuality.setStyleSheet("position: absolute;background: #F4F4F4;border-radius: 8px;text-align: center;color: #333;")
		if self.thirdQuality.styleSheet().split("background: ")[1].split(";")[0] != "#FFF":
			self.thirdQuality.setStyleSheet("position: absolute;background: #F4F4F4;border-radius: 8px;text-align: center;color: #333;")
		if self.fourthQuality.styleSheet().split("background: ")[1].split(";")[0] != "#FFF":
			self.fourthQuality.setStyleSheet("position: absolute;background: #F4F4F4;border-radius: 8px;text-align: center;color: #333;")

	def getQualityThread(self, data):
		self.disabledAll()
		targeturl = data.statusTip()
		printd("Fetching: " + targeturl)
		webdata = getDownload(targeturl)

		# Clear status tips
		self.firstQuality.setStatusTip("")
		self.secondQuality.setStatusTip("")
		self.thirdQuality.setStatusTip("")
		self.fourthQuality.setStatusTip("")

		# Parse quality
		isFirst = False
		matched_any = False
		for item in webdata:
			stream_link = webdata[item]
			if "360p" in item:
				self.firstQuality.setStatusTip(stream_link)
				matched_any = True
				if not isFirst:
					self.firstQuality.setStyleSheet("position: absolute;background: #2D2D2D;border-radius: 8px;text-align: center;color: #fff;")
					isFirst = True
				else:
					self.firstQuality.setStyleSheet("position: absolute;background: #F4F4F4;border-radius: 8px;text-align: center;color: #333;")
			elif "480p" in item:
				self.secondQuality.setStatusTip(stream_link)
				matched_any = True
				if not isFirst:
					self.secondQuality.setStyleSheet("position: absolute;background: #2D2D2D;border-radius: 8px;text-align: center;color: #fff;")
					isFirst = True
				else:
					self.secondQuality.setStyleSheet("position: absolute;background: #F4F4F4;border-radius: 8px;text-align: center;color: #333;")
			elif "720p" in item or "hd" in item.lower():
				self.thirdQuality.setStatusTip(stream_link)
				matched_any = True
				if not isFirst:
					self.thirdQuality.setStyleSheet("position: absolute;background: #2D2D2D;border-radius: 8px;text-align: center;color: #fff;")
					isFirst = True
				else:
					self.thirdQuality.setStyleSheet("position: absolute;background: #F4F4F4;border-radius: 8px;text-align: center;color: #333;")
			elif "1080p" in item:
				self.fourthQuality.setStatusTip(stream_link)
				matched_any = True
				if not isFirst:
					self.fourthQuality.setStyleSheet("position: absolute;background: #2D2D2D;border-radius: 8px;text-align: center;color: #fff;")
					isFirst = True
				else:
					self.fourthQuality.setStyleSheet("position: absolute;background: #F4F4F4;border-radius: 8px;text-align: center;color: #333;")

		# Fallback if quality dictionary keys didn't match standard quality strings
		if webdata and not matched_any:
			first_link = next(iter(webdata.values()))
			self.thirdQuality.setStatusTip(first_link)
			self.thirdQuality.setStyleSheet("position: absolute;background: #2D2D2D;border-radius: 8px;text-align: center;color: #fff;")

		active_quality = self.getAnimeQuality()
		if active_quality:
			self.StreamingBtn.setEnabled(True)
			self.StreamingBtn.setStyleSheet("padding: 12px 8px;position: absolute;background: #E84545;border-radius: 4px;color: #FFFFFF;")
		else:
			self.StreamingBtn.setDisabled(True)
			self.StreamingBtn.setStyleSheet("padding: 12px 8px;position: absolute;background: #2D2D2D;border-radius: 4px;color: #FFFFFF;")

		self.DownloadBtn.setEnabled(True)
		self.DownloadBtn.setStyleSheet("padding: 12px 8px;position: absolute;border: 1px solid rgba(45, 45, 45, 0.6);border-radius: 4px;color: #000;background: #fff;")
		self.enabledAll()

	def getDownload(self, data):
		targeturl = self.getAnimeQuality()
		self.DownloadBtn.setEnabled(True)
		if targeturl:
			self.StreamingBtn.setEnabled(True)
		else:
			self.StreamingBtn.setEnabled(False)
		if hasattr(self, 'downloadURL'):
			self.downloadURL.setPlainText(targeturl)

	def doStreaming(self):
		self.disabledAll()
		targeturl = self.getAnimeQuality()

		# Auto-fetch stream link if quality has not been manually clicked yet
		if not targeturl and self.AnimeEps.currentItem():
			ep_url = self.AnimeEps.currentItem().statusTip()
			if ep_url:
				dl_dict = getDownload(ep_url)
				if dl_dict:
					targeturl = next(iter(dl_dict.values()))

		if not targeturl and self.AnimeEps.currentItem():
			targeturl = self.AnimeEps.currentItem().statusTip()

		if not targeturl:
			alert = QMessageBox()
			alert.setWindowTitle("Peringatan")
			alert.setText("Silakan pilih episode terlebih dahulu.")
			alert.exec()
			self.enabledAll()
			return

		if self.current_stream_dialog:
			try:
				self.current_stream_dialog.close()
			except Exception:
				pass
			self.current_stream_dialog = None

		dialog = Streaming(self)
		dialog.setWindowModality(Qt.NonModal)
		dialog.setWindowFlag(Qt.WindowCloseButtonHint, True)
		dialog.show()
		self.current_stream_dialog = dialog

		printd("Fetching stream for: " + targeturl)
		try:
			zdirect = getStream(targeturl)
			if not zdirect:
				zdirect = targeturl
			ep_url = self.AnimeEps.currentItem().statusTip() if self.AnimeEps.currentItem() else ""
			t = threading.Thread(target=self.start_mpv, name="MPV Player", args=(zdirect, ep_url,), daemon=True)
			t.start()

			# Save history
			try:
				if self.statusTip():
					d = eval(self.statusTip())
					if isinstance(d, dict) and 'url' in d:
						ep = self.AnimeEps.currentItem().statusTip() if self.AnimeEps.currentItem() else ""
						history = getHistoryAnime(d['url'])
						if ep and ep not in history:
							history.append(ep)
						d['history'] = history
						saveHistoryAnime(d['url'], str(d))
			except Exception as hist_err:
				printd("History save error: " + str(hist_err))
		except Exception as err:
			alert = QMessageBox()
			alert.setWindowTitle("Peringatan")
			alert.setText(str(err))
			alert.exec()
			if self.current_stream_dialog:
				self.current_stream_dialog.close()
				self.current_stream_dialog = None
			self.enabledAll()

	def doDownload(self, data):
		targeturl = self.getAnimeQuality()
		if not targeturl and self.AnimeEps.currentItem():
			targeturl = self.AnimeEps.currentItem().statusTip()
		if targeturl:
			printd("Open: " + targeturl)
			webbrowser.open(targeturl)

	def getAnimeQuality(self):
		targeturl = ""
		if self.firstQuality.styleSheet().split("background: ")[1].split(";")[0] == "#2D2D2D":
			targeturl = self.firstQuality.statusTip()
		if self.secondQuality.styleSheet().split("background: ")[1].split(";")[0] == "#2D2D2D":
			targeturl = self.secondQuality.statusTip()
		if self.thirdQuality.styleSheet().split("background: ")[1].split(";")[0] == "#2D2D2D":
			targeturl = self.thirdQuality.statusTip()
		if self.fourthQuality.styleSheet().split("background: ")[1].split(";")[0] == "#2D2D2D":
			targeturl = self.fourthQuality.statusTip()
		return targeturl

	def disabledAll(self):
		self.AnimeEps.setDisabled(True)
		self.firstQuality.setDisabled(True)
		self.secondQuality.setDisabled(True)
		self.thirdQuality.setDisabled(True)
		self.fourthQuality.setDisabled(True)
		self.DownloadBtn.setDisabled(True)
		self.StreamingBtn.setDisabled(True)

	def enabledAll(self):
		self.AnimeEps.setEnabled(True)
		self.firstQuality.setEnabled(True)
		self.secondQuality.setEnabled(True)
		self.thirdQuality.setEnabled(True)
		self.fourthQuality.setEnabled(True)
		self.DownloadBtn.setEnabled(True)
		self.StreamingBtn.setEnabled(True)

	def saveAnime(self):
		try:
			d = self.statusTip()
			parsed_d = eval(d) if d else {}
			anime_url = parsed_d.get('url', d) if isinstance(parsed_d, dict) else d
			if anime_url in getSavedAnime():
				deleteDataAnime(anime_url)
				self.saveThis.setIcon(QtGui.QIcon(":/icons/resources/bookmark_outline.svg"))
				self.saveThis.setStyleSheet("padding: 12px 8px;\nposition: absolute;\nborder: 1px solid rgba(45, 45, 45, 0.3);\nborder-radius: 4px;\ncolor: #000;\nbackground: #fff;")
			else:
				saveDataAnime(anime_url, d if isinstance(parsed_d, dict) else str({'url': d}))
				self.saveThis.setIcon(QtGui.QIcon(":/icons/resources/bookmark.svg"))
				self.saveThis.setStyleSheet("padding: 12px 8px;\nposition: absolute;\nborder: 1px solid rgba(45, 45, 45, 0.8);\nborder-radius: 4px;\ncolor: #000;\nbackground: #fff;")
		except Exception as e:
			printd("saveAnime error: " + str(e))

	def playNextEpisode(self, next_row):
		if next_row < self.AnimeEps.count():
			self.AnimeEps.setCurrentRow(next_row)
			item = self.AnimeEps.item(next_row)
			if item:
				ep_url = item.statusTip()
				if ep_url:
					printd(f"Auto-playing episode at index {next_row}: {ep_url}")
					self.disabledAll()
					if self.current_stream_dialog:
						try:
							self.current_stream_dialog.close()
						except Exception:
							pass
						self.current_stream_dialog = None

					dialog = Streaming(self)
					dialog.setWindowModality(Qt.NonModal)
					dialog.show()
					self.current_stream_dialog = dialog

					# Run network fetch in background thread so Qt GUI never freezes!
					def fetch_next_stream():
						try:
							dl_dict = getDownload(ep_url)
							stream_url = next(iter(dl_dict.values())) if dl_dict else ep_url
							zdirect = getStream(stream_url) or stream_url
							self.stream_ready_signal.emit(zdirect, ep_url)
						except Exception as err:
							printd("fetch_next_stream error: " + str(err))
							self.mpv_finished_signal.emit(-1, next_row)

					threading.Thread(target=fetch_next_stream, daemon=True).start()

	def onStreamReady(self, stream_url, ep_url):
		t = threading.Thread(target=self.start_mpv, name="MPV Player", args=(stream_url, ep_url,), daemon=True)
		t.start()

	def start_mpv(self, url, watch_url):
		mpv_cmd = get_mpv_cmd()
		printd("Launching MPV: " + mpv_cmd + " " + url)

		ref_url = watch_url if watch_url and watch_url.startswith('http') else "https://narto-drama.com/"
		ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
		exit_code = -1
		try:
			cmd_list = [
				mpv_cmd,
				'--no-ytdl',
				f'--user-agent={ua}',
				f'--referrer={ref_url}',
				'--http-header-fields=Origin: https://narto-drama.com',
				url
			]
			p = subp.Popen(cmd_list)
			while p.poll() is None:
				time.sleep(1)
			exit_code = p.returncode
		except Exception as e:
			printd("MPV execution error: " + str(e))
			# Fallback: Open stream URL or episode watch page in web browser
			try:
				webbrowser.open(ref_url)
			except Exception as b_err:
				printd("Browser open error: " + str(b_err))

		# Safely emit signal to main GUI thread - zero UI manipulation from secondary thread!
		self.mpv_finished_signal.emit(exit_code, self.AnimeEps.currentRow())

	def onMpvFinished(self, exit_code, curr_row):
		# Safely close dialog on the main GUI thread
		if self.current_stream_dialog:
			try:
				self.current_stream_dialog.close()
			except Exception:
				pass
			self.current_stream_dialog = None

		if self.AnimeEps.currentItem():
			eptitle = self.AnimeEps.currentItem().text()
			if "√" not in eptitle:
				self.AnimeEps.currentItem().setText("√ " + eptitle)
		self.enabledAll()

		# Auto-play next episode if video finished playing naturally (exit_code 0)
		if exit_code == 0 and curr_row >= 0 and curr_row < self.AnimeEps.count() - 1:
			self.playNextEpisode(curr_row + 1)


class Streaming(QDialog, Ui_Streaming):
	def __init__(self, parent=None):
		super().__init__(parent)
		self.setupUi(self)
		self.setWindowTitle("Memuat Stream - DracinIndo")


class About(QDialog, Ui_About):
	def __init__(self, parent=None):
		super().__init__(parent)
		self.setupUi(self)
		self.setWindowTitle("Tentang DracinIndo")

		self.aboutSource.setText(self.aboutSource.text().replace("__pythonVer__", python_version()))
		self.aboutSource.linkActivated.connect(self.openURL)
		self.closeBtn.clicked.connect(self.close)
		self.githubBtn.clicked.connect(self.openGithub)
		self.donateBtn.clicked.connect(self.openDonate)

	def openURL(self, url):
		webbrowser.open(url)

	def openGithub(self):
		webbrowser.open("https://github.com/FuzeHere/PyAnimeIndo")

	def openDonate(self):
		webbrowser.open("https://ko-fi.com/ayrahikari")


class Settings(QDialog, Ui_Settings):
	def __init__(self, parent=None):
		super().__init__(parent)
		self.setupUi(self)
		self.setWindowTitle("Pengaturan - DracinIndo")

		settings = loadSettings()
		if settings.get("mpv_path"):
			self.mpvCustomPath.setText(settings['mpv_path'])

		if settings.get("http_proxy"):
			self.httpProxyInput.setText(settings['http_proxy'])

		if settings.get("https_proxy"):
			self.httpsProxyInput.setText(settings['https_proxy'])

		if settings.get("slow_mode") and eval(settings['slow_mode']):
			self.slowModeCheck.setChecked(True)

		self.mpvBrowseBtn.clicked.connect(self.browseMpv)
		self.saveSettingsBtn.clicked.connect(self.save)
		self.installA4kHigh.clicked.connect(self.installA4kH)
		self.installA4kLow.clicked.connect(self.installA4kL)

	def browseMpv(self):
		fileName, _ = QFileDialog.getOpenFileName(self, "Pilih MPV Executable", "", "Executables (*.exe);;All Files (*)")
		if fileName:
			self.mpvCustomPath.setText(fileName)

	def save(self):
		s = loadSettings()
		s["mpv_path"] = self.mpvCustomPath.text()
		s["http_proxy"] = self.httpProxyInput.text()
		s["https_proxy"] = self.httpsProxyInput.text()
		s["slow_mode"] = str(self.slowModeCheck.isChecked())
		saveSettings(s)
		self.close()

	def installA4kH(self):
		try:
			downloadAnime4K()
			writeHighA4K()
			msg = QMessageBox()
			msg.setText("Sukses menginstall Anime4K High Config!")
			msg.exec()
		except Exception as e:
			msg = QMessageBox()
			msg.setText("Gagal menginstall Anime4K: " + str(e))
			msg.exec()

	def installA4kL(self):
		try:
			downloadAnime4K()
			writeLowA4K()
			msg = QMessageBox()
			msg.setText("Sukses menginstall Anime4K Low Config!")
			msg.exec()
		except Exception as e:
			msg = QMessageBox()
			msg.setText("Gagal menginstall Anime4K: " + str(e))
			msg.exec()


if __name__ == "__main__":
	app = QApplication(sys.argv)
	main = MainWindow()
	main.show()
	sys.exit(app.exec_())
