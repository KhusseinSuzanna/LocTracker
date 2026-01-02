const sql = require('../model/sql_proc');
const logger = require('../../core/logger');
const config = require('config');
const request = require('request');
const { Client } = require('@googlemaps/google-maps-services-js');
const cron = require('node-cron');
const uuid = require('uuid');
const fs = require('fs');
const path = require('path');
const formidable = require('formidable');

let RecordId = -1;

class LocTracker {
    constructor () {
        this.writeLog = false;
    }

    writeDetailLog (message) {
        if (this.writeLog) {
            logger.log.info(message);
        }
    }

    get writeLog () {
        return this._writeLog;
    }

    set writeLog (value) {
        this._writeLog = value;
    }

    getCarByLocTrackerId (cars, id) {
        return cars.find(x => x.GpsId === id);
    }

    getPicPath (subfolder, withMainPath) {
        const datetime = new Date();
        const dt = datetime.getFullYear().toString() + (datetime.getMonth() + 1).toString() + datetime.getDate().toString();
        if (withMainPath) {
            return config.get('pic_folder') + '/' + subfolder + dt;
        } else {
            return subfolder + dt;
        }
    }

    getPicFile (ext) {
        const datetime = new Date();
        const tm = datetime.getHours().toString() + '_' + datetime.getMinutes().toString() + '_' + datetime.getSeconds().toString() + '_';
        return tm + uuid.v4().toString().slice(1, 13) + ext;
    }

    createFolder (folder) {
        if (!fs.existsSync(folder)) {
            fs.mkdirSync(folder);
        }
    }

    deleteFile (filePath) {
        if (filePath) {
            fs.unlink(filePath, function (err) {
                if (err) {
                    logger.log.error(err.message);
                }
            });
        }
    }

    async loadActivityLocTracker () {
        const self = this;
        const proxiedRequest = request.defaults({ strictSSL: false });
        proxiedRequest.get(`https://locator.lt/LoctrackerFieldService/REST/v1/${config.get('locTrackerLogin')}/activities?password=${config.get('locTrackerPass')}&latestRecordId=${RecordId}`, async function (err, resp, body) {
            if (err) {
                logger.dev_log('error in loadActivityLocTracker: ' + err.message);
                logger.log.error('error in loadActivityLocTracker: ' + err.message);
            } else {
                try {
                    const LocData = JSON.parse(body);
                    if (LocData.status === 200) {
                        RecordId = LocData.latestRecordId;
                    }

                    for (let i = 0; i < LocData.activitiesList.length; i++) {
                        if ((LocData.activitiesList[i].type !== 'TASK_TAG_ARRIVE') && (LocData.activitiesList[i].type !== 'TASK_TAG_ACTION_END') &&
                         (LocData.activitiesList[i].type !== 'TASK_ACTIVATE') &&
                         (LocData.activitiesList[i].type !== 'NEW_SCANNER_REPORT') && (LocData.activitiesList[i].type !== 'TASK_ATTACHMENT')) continue;
                        let type;
                        switch (LocData.activitiesList[i].type) {
                        case 'TASK_TAG_ARRIVE':
                            type = 0;
                            break;
                        case 'TASK_TAG_ACTION_END':
                            type = 1;
                            break;
                        case 'TASK_ACTIVATE':
                            type = 2;
                            break;
                        case 'NEW_SCANNER_REPORT':
                        case 'TASK_ATTACHMENT':
                            type = 3;
                            break;
                        }
                        if (type === 3) {
                            const prepareRecord = {
                                Date: LocData.activitiesList[i].created,
                                deviceNumber: LocData.activitiesList[i].deviceNumber,
                                fileId: LocData.activitiesList[i].fileId
                            };
                            await sql.save_driver_message(prepareRecord)
                            .catch(function (err) {
                                logger.log.info('saveMessage: ' + err.message);
                                logger.dev_log('saveMessage: ' + err.message);
                            });
                            continue;
                        };
                        if ((LocData.activitiesList[i].taskLocalId === '') || (!('taskLocalId' in LocData.activitiesList[i]))) continue;
                        const prepareRecord = {
                            PointId: LocData.activitiesList[i].taskLocalId,
                            Date: LocData.activitiesList[i].created,
                            Type: type,
                            TaskID: LocData.activitiesList[i].taskId
                        };

                        await sql.update_Point_Status(prepareRecord)
                            .catch(function (err) {
                                logger.log.error('update_Point_Status: ' + err.message);
                                logger.dev_log('update_Point_Status: ' + err.message);
                            });
                    }
                } catch (e) {
                    logger.dev_log(body);
                    logger.dev_log(e.message);
                }
            }
        });
    }

    async getFilesForDownload () {
        const self = this;
        const data = await sql.get_object('sp_mob_sel_FilesForLocTracker');

        for (let i = 0; i < data.length; i++) {
            await self.saveMessage(data[i].PathPictureToMessage);
        }
    }

    async updateFiles () {
        const self = this;
        setInterval(function () {
            self.getFilesForDownload();
        }, 120000);
    }

    async saveMessage (fileId) {
        const self = this;
        var fp = await self.savePicture(fileId);
        logger.log.info(fp);
        if (fp !== '') {
            await sql.update_driver_message(fileId, self.getPicPath('', false) + '/' + fp)
                .catch(function (err) {
                    logger.log.info('saveMessage: ' + err.message);
                    logger.dev_log('saveMessage: ' + err.message);
                });
        };     
    }

    savePicture (fileId) {
        const self = this;
        return new Promise(function (resolve, reject) {
            try {
                const localPath = self.getPicPath('', true);
                const localSmallPath = self.getPicPath('Small/', true);
                self.createFolder(localPath);
                self.createFolder(localSmallPath);
                var regexp = /filename=\"(.*)\"/gi;
                let filename;
                let ext;

                const fileRq = request.defaults({ strictSSL: false });
                const r = fileRq.get(`https://locator.lt/LoctrackerFieldService/REST/v1/${config.get('locTrackerLogin')}/files/${fileId}?password=${config.get('locTrackerPass')}`) //, async function (err, resp, body) {
                    .on('error', function (err) {
                        logger.log.error(err.message);
                    })
                    .on('response', function (res) {
                        logger.log.info(res.statusCode);
                        if(res.headers['content-disposition']) { 
                        filename = regexp.exec( res.headers['content-disposition'] )[1];
                        logger.log.info(filename);
                        ext = path.extname(filename);
                        r.pipe(fs.createWriteStream(localPath + '/' + filename ));
                        logger.log.info(localPath + '/' + filename);
                        resolve(filename);
                        }
                        else {
                            logger.log.info('не получили файл ' + fileId); 
                            resolve('');
                        }   
                    }
                    )
            } catch (error) {
                logger.log.error(error.message);
                reject(error);
            }
        });
    }

    async updateActivityStream () {
        const self = this;
        setInterval(function () {
            self.loadActivityLocTracker(undefined);
        }, 10000);
    }
 
    async loadLocTrackerPosition () {
        const self = this;
        const cars = await sql.get_object('sp_gps_SelCarsForLocTracker');
        const autos = {};
        const proxiedRequest = request.defaults({ strictSSL: false });
        proxiedRequest.get(`https://locator.lt/LoctrackerFieldService/REST/v1/${config.get('locTrackerLogin')}/positions?password=${config.get('locTrackerPass')}`, async function (err, resp, body) {
            if (err) {
                logger.dev_log('error in loadLocTrackerPosition: ' + err.message);
                logger.log.error('error in loadLocTrackerPosition: ' + err.message);
            } else {
                try {
                    const LocData = JSON.parse(body);
                    for (let i = 0; i < LocData.positions.length; i++) {
                        const id = LocData.positions[i].deviceNumber;
                        const prepareRecord = {
                            id: id,
                            date: LocData.positions[i].time,
                            sql_car: self.getCarByLocTrackerId(cars, id)
                        };
                        let needWrite = false;
                        if (prepareRecord.sql_car) {
                            if (autos[id] === undefined) {
                                prepareRecord.cur_date = prepareRecord.date;
                                autos[id] = prepareRecord;
                                needWrite = true;
                            }
                            self.writeDetailLog('need write: ' + needWrite + ' | carName: ' + prepareRecord.sql_car.GpsName + ' | date: ' + prepareRecord.date);
                        } else if (!prepareRecord.sql_car) {
                            self.writeDetailLog('sql_car undefined ' + 'object_id = ' + LocData.positions[i].deviceNumber);
                        }

                        if (needWrite) {
                            const address = await self.LoadCoordinates(LocData.positions[i].lat, LocData.positions[i].lng);
                            logger.log.info(address);
                            let countryName;
                            let countryShortName;
                            let cityName;
                            for (let j = 0; j < address.address_components.length; j++) {
                                if (address.address_components[j].types[0] === 'country') {
                                    countryName = address.address_components[j].long_name;
                                    countryShortName = address.address_components[j].short_name;
                                }
                                if (address.address_components[j].types[0] === 'locality') {
                                    cityName = address.address_components[j].long_name;
                                }
                            }
                            const adr = {
                                fulladdress: address.formatted_address,
                                country: countryName,
                                shortCountry: countryShortName,
                                city: cityName
                            };
                            sql.save_locTracker_Position(LocData.positions[i], prepareRecord, adr)
                                .catch(function (err) {
                                    logger.log.error('save_locTracker_Position: ' + err.message);
                                    logger.dev_log('save_locTracker_Position: ' + err.message);
                                });
                            sql.save_locTracker_data(LocData.positions[i], prepareRecord, self.writeLog, adr)
                                .catch(function (err) {
                                    logger.log.error('sp_gps_AddData_LocTracker: ' + err.message);
                                    logger.dev_log('sp_gps_AddData_LocTracker: ' + err.message);
                                });
                        }
                    }
                } catch (e) {
                    logger.dev_log(body);
                    logger.dev_log(e.message);
                }
            }
        });
    }

    async LoadCoordinates (lt, lg) {
        return new Promise(function (resolve, reject) {
            const client = new Client({});
            client
                .reverseGeocode({
                    params: {
                        key: config.get('GoogleAPIKey'),
                        latlng: {
                            lat: lt,
                            lng: lg
                        }
                    }
                })
                .then((gcResponse) => {
                    const str = JSON.parse(JSON.stringify(gcResponse.data.results[0]));
                    resolve(str);
                })
                .catch((e) => {
                    console.log(e);
                });
        });
    }

    async updatePosition () {
        const self = this;
        cron.schedule('0 8,12,16 * * 1-5', () => {
            self.loadLocTrackerPosition(undefined);
        });
    }

    async updatePositionWeekend () {
        const self = this;
        cron.schedule('0 8 * * 6-7', () => {
            self.loadLocTrackerPosition(undefined);
        });
    }

    sendTask = async function (req, res) {
        const params = new URL(req.url, 'http://localhost:3020/').searchParams;
        const trackerId = params.get('trackerId');
        const proxiedRequest = request.defaults({ strictSSL: false });
        const options = {
            url: `https://locator.lt/LoctrackerFieldService/REST/v1/${config.get('locTrackerLogin')}/tasks/${trackerId}/last`,
            method: 'POST',
             headers: {
                ContentType : 'application/json',
                CharSet : 'utf-8'
            }, 
            json: true,
            body: req.body
        };
        proxiedRequest.post(options, async function (err, resp, body) {
            if (err) {
                logger.dev_log('error in sendTask: ' + err.message);
                logger.log.error('error in sendTask: ' + err.message);
            } else {
                try {
                    res.json(body);
                } catch (e) {
                    logger.dev_log(body);
                    logger.dev_log(e.message);
                    res.json(body);
                }
            }
        });
    }

    uploadFile = async function (req, res) {
        const self = this;
        const tempDir = 'temp';
        const form = formidable({
            multiples: true,
            encoding: 'utf-8',
            allowEmptyFiles: false,
            keepFilenames: true, 
            uploadDir: tempDir
        });
        form.parse(req, function (error, fields, files) {
        if (error) {
            res.json({ error: 1, message: error.message });
        } else {
            try {
                const params = new URL(req.url, 'http://localhost:3020/').searchParams;
                const file = params.get('file');

                        let filePath;
                        filePath = files.file.path;
                        const filePathNew = tempDir + "/" + files.file.name;
                        fs.rename(
                            filePath,
                            filePathNew,
                            () => {
                                const options = {
                                    method: 'POST',
                                    url: `https://locator.lt/LoctrackerFieldService/REST/v1/${config.get('locTrackerLogin')}/attachments/upload`,
                                    headers: {
                                        ContentType: 'multipart/form-data; boundary=----------------------------boundary'
                                    },
                                    formData: {
                                        password: config.get('locTrackerPass')
                                    }
                                };
                                if (filePathNew) {
                                    options.formData['file'] = {
                                        fileName: files.file.name,
                                        value: fs.createReadStream(filePathNew),
                                        options: {
                                            contentType: 'multipart/form-data; boundary=----------------------------boundary'
                                        }
                                    };
                                }
                                request(options, function (e, response) {
                                    if (e) {
                                        logger.log.error(e.message);
                                        self.deleteFile(filePathNew);
                                        res.json({ error: 2, message: e.message });
                                    } else {
                                        try {
                                            const answer = JSON.parse(response.body);
                                            self.deleteFile(filePathNew);
                                            res.json(answer);
                                        } catch (error) {
                                            logger.log.error(error.message);
                                            self.deleteFile(filePathNew);
                                            res.json({ error: 5, message: error.message });
                                        }
                                    }
                                });
                            }
                          );
                    } catch (err) {
                        logger.log.error(err.message);
                        res.json({ error: 6, message: err.message });
                    }
                }
            });
    }

    attachFileToTask = async function (req, res) {
        const params = new URL(req.url, 'http://localhost:3020/').searchParams;
        const fileId = params.get('fileId');
        const taskId = params.get('taskId');
        const proxiedRequest = request.defaults({ strictSSL: false });
        const options = {
            url: `https://locator.lt/LoctrackerFieldService/REST/v1/${config.get('locTrackerLogin')}/tasks/attach`,
            method: 'POST',
            headers: {

                ContentType : 'application/json',
                CharSet : 'utf-8'
            }, 
            json: true,
            body: JSON.parse(`{"password" : "${config.get('locTrackerPass')}",` + `"taskId" : ${taskId}, ` +
            `"attachmentId" : "${fileId}"}`)
        };
        proxiedRequest.post(options, async function (err, resp, body) {
            if (err) {
                logger.dev_log('error in attachFileToTask: ' + err.message);
                logger.log.error('error in attachFileToTask: ' + err.message);
            } else {
                try {
                    res.json(body);
                } catch (e) {
                    logger.dev_log(body);
                    logger.dev_log(e.message);
                    res.json(body);
                }
            }
        });
    }

    getPlace = async function (req, res) {
        const params = new URL(req.url, 'http://localhost:3020/').searchParams;
        const deviceNumber = params.get('deviceNumber');
        const proxiedRequest = request.defaults({ strictSSL: false });
        const options = {
            url: `https://locator.lt/LoctrackerFieldService/REST/v1/${config.get('locTrackerLogin')}/positions?password=${config.get('locTrackerPass')}`,
            method: 'GET',
            json: true,
            body: req.body
        };
        proxiedRequest.get(options, async function (err, resp, body) {
            if (err) {
                logger.dev_log('error in getPlace: ' + err.message);
                logger.log.error('error in getPlace: ' + err.message);
            } else {
                try {
                    for (let i = 0; i < body.positions.length; i++) {
                        if (body.positions[i].deviceNumber === deviceNumber) {
                            res.json(body.positions[i]);
                            break;
                        }
                    }
                } catch (e) {
                    res.json(body);
                    logger.dev_log(body);
                    logger.dev_log(e.message);
                }
            }
        });
    }

    sendMessage = async function (req, res) {
        const params = new URL(req.url, 'http://localhost:3020/').searchParams;
        const trackerId = params.get('trackerId');
        const proxiedRequest = request.defaults({ strictSSL: false });
        const options = {
            url: `https://locator.lt/LoctrackerFieldService/REST/v1/${config.get('locTrackerLogin')}/messages/${trackerId}`,
            method: 'POST',
            json: true,
            body: req.body
        };
        proxiedRequest.post(options, async function (err, resp, body) {
            if (err) {
                logger.dev_log('error in sendMessage: ' + err.message);
                logger.log.error('error in sendMessage: ' + err.message);
            } else {
                try {
                    res.json(body);
                } catch (e) {
                    logger.dev_log(body);
                    logger.dev_log(e.message);
                    res.json(body);
                }
            }
        });
    }

    sendFile = async function (req, res) {
        const params = new URL(req.url, 'http://localhost:3020/').searchParams;
        const trackerId = params.get('trackerId');
        const proxiedRequest = request.defaults({ strictSSL: false });
        const options = {
            url: `https://locator.lt/LoctrackerFieldService/REST/v1/${config.get('locTrackerLogin')}/messages/${trackerId}/attach`,
            method: 'POST',
            json: true,
            body: req.body
        };
        proxiedRequest.post(options, async function (err, resp, body) {
            if (err) {
                logger.dev_log('error in sendFile: ' + err.message);
                logger.log.error('error in sendFile: ' + err.message);
            } else {
                try {
                    res.json(body);
                } catch (e) {
                    logger.dev_log(body);
                    logger.dev_log(e.message);
                    res.json(body);
                }
            }
        });
    }

    async loadCarsInfo (req, res) {
        const self = this;
        const cars = await sql.get_object('sp_node_sel_LoctrackerGroupCars');
        const proxiedRequest = request.defaults({ strictSSL: false });
        proxiedRequest.get(`https://locator.lt/LoctrackerFieldService/REST/v1/${config.get('locTrackerLogin')}/fleet/state?password=${config.get('locTrackerPass')}`, async function (err, resp, body) {
            if (err) {
                logger.dev_log('error in loadCarsInfo: ' + err.message);
                logger.log.error('error in loadCarsInfo: ' + err.message);
                res.json(400);
            } else {
                try {
                    const LocData = JSON.parse(body);
                    if (LocData.status === 200) {

                        for (let i = 0; i < LocData.devices.length; i++) {
                                if (self.getCarByLocTrackerId(cars, LocData.devices[i].device.number)) {
                                const prepareRecord = {
                                    sql_car: self.getCarByLocTrackerId(cars, LocData.devices[i].device.number),
                                    carTrailer: LocData.devices[i].device.name,
                                    driver: LocData.devices[i].tacho ? LocData.devices[i].tacho.driverName : null,
                                    workStart: LocData.devices[i].tacho ? LocData.devices[i].tacho.workPeriodStart - 7200000 : null,
                                    workEnd: LocData.devices[i].tacho ? LocData.devices[i].tacho.workPeriodExpectedEnd - 7200000 : null,
                                    distance: LocData.devices[i].activeTaskState ? LocData.devices[i].activeTaskState.distToTask / 1000 : null,
                                    taskId: LocData.devices[i].activeTaskState ? LocData.devices[i].activeTaskState.taskId : null,
                                    driveTime: LocData.devices[i].tacho ? LocData.devices[i].tacho.driveTimeCurrentDay.durationRemaining - 3600 : null
                                };
                                 await sql.save_CarsInfo(prepareRecord)
                                .catch(function (err) {
                                    logger.log.info('save_CarsInfo: ' + err.message);
                                    logger.dev_log('save_CarsInfo: ' + err.message);
                                });
                            }
                        }
                        res.json(200);
                    }
                } catch (e) {
                    logger.dev_log(body);
                    logger.dev_log(e.message);
                }
            }
        });
    }

    async loadCarsGroups (req, res) {
        const self = this;
        const cars = await sql.get_object('sp_gps_SelCarsForLocTracker');
        await sql.get_object('sp_node_del_GroupLocTracker');
        const proxiedRequest = request.defaults({ strictSSL: false });
        proxiedRequest.get(`https://locator.lt/LoctrackerFieldService/REST/v1/${config.get('locTrackerLogin')}/devices/groups?password=${config.get('locTrackerPass')}`, async function (err, resp, body) {
            if (err) {
                logger.dev_log('error in loadCarsGroups: ' + err.message);
                logger.log.error('error in loadCarsGroups: ' + err.message);
                res.json(400);
            } else {
                try {
                    const LocData = JSON.parse(body);
                    if (LocData.status === 200) {

                        for (let i = 0; i < LocData.groups.length; i++) {
                                for (let j = 0; j < LocData.groups[i].devices.length; j++) {
                                    if (self.getCarByLocTrackerId(cars, LocData.groups[i].devices[j])) {
                                        const prepareRecord = {
                                            sql_car: self.getCarByLocTrackerId(cars, LocData.groups[i].devices[j]),
                                            groupName: LocData.groups[i].name
                                        };
                                        await sql.save_CarsGroup(prepareRecord)
                                        .catch(function (err) {
                                            logger.log.info('save_CarsGroup: ' + err.message);
                                            logger.dev_log('save_CarsGroup: ' + err.message);
                                        });
                                }
                                
                            }
                        }
                        res.json(200);
                    }
                } catch (e) {
                    logger.dev_log(body);
                    logger.dev_log(e.message);
                }
            }
        });
    }

    async updateCarGroups () {
        const self = this;
        cron.schedule('14 9 * * *', () => {
            self.loadCarsGroups(undefined);
        });
        cron.schedule('59 13 * * *', () => {
            self.loadCarsGroups(undefined);
        });
    }

    async updateCarInfo () {
        const self = this;
        cron.schedule('15 9 * * *', () => {
            self.loadCarsInfo(undefined);
        });
        cron.schedule('0 14 * * *', () => {
            self.loadCarsInfo(undefined);
        });
    }

}

const loctracker = new LocTracker();
loctracker.loadActivityLocTracker();
loctracker.updateActivityStream();
loctracker.updateFiles();
loctracker.updatePosition();
loctracker.updatePositionWeekend();
loctracker.updateCarGroups();
loctracker.updateCarInfo();

module.exports = loctracker;
