const sql = require('mssql');
const db = require('./db');
const dateFormat = require('dateformat');
const logger = require('../../core/logger');

exports.get_object = function (procName) {
    return new Promise(function (resolve, reject) {
        if (db.pool.connected === false) {
            db.reconnect();
        }
        const sqlQuery = new sql.Request(db.pool);
        sqlQuery
            .execute(procName, (err, result) => {
                if (err != null) {
                    console.log(err.message);
                    reject(err);
                } else {
                    resolve(result.recordsets[0]);
                }
            });
    });
};

function dateToSQLStr (date) {
    return date ? dateFormat(date, 'yyyymmdd HH:MM:ss') : null;
}

function GetValue (value) {
    return (value !== undefined) ? value : null;
}

function secondsToDhms (seconds) {
    seconds = Number(seconds);
    var d = Math.floor(seconds / (3600*24));
    var h = Math.floor(seconds % (3600*24) / 3600);
    var m = Math.floor(seconds % 3600 / 60);
    
    var dDisplay = d > 0 ? d + (d == 1 ? " day: " : " days: ") : "";
    var hDisplay = h > 0 ? h + (h == 1 ? " H: " : " H: ") : "";
    var mDisplay = m > 0 ? m + (m == 1 ? " min " : " min ") : "";
    return dDisplay + hDisplay + mDisplay;
    }

exports.save_locTracker_data = function (data, armData, writeLog, adr) {
    return new Promise(function (resolve, reject) {
        try {
            if (db.pool.connected === false) {
                if (db.pool.connecting === false) {
                    db.reconnect();
                    throw new Error('save_locTracker_data. Connection is closed. Start reconnect');
                } else {
                    throw new Error('save_locTracker_data. Connection is closed. Reconnecting');
                }
            }

            const sqlQuery = new sql.Request(db.pool);
            sqlQuery
                .input('Car_Id', sql.UniqueIdentifier, armData.sql_car.CarID)
                .input('Object_Name', sql.NVarChar(100), armData.sql_car.GpsName)
                .input('DateTime', sql.NVarChar(100), dateToSQLStr(new Date()))
                .input('Latitude', sql.Float, data.lat)
                .input('Longitude', sql.Float, data.lng)
                .input('GPSDateTime', sql.NVarChar(100), dateToSQLStr(armData.date))
                .input('Mileage', sql.Float, data.odometerValue)
                .input('Speed', sql.Float, data.speed)
                .input('Place', sql.NVarChar(512), GetValue(adr.fulladdress))
                .input('Country', sql.NVarChar(24), GetValue(adr.country))
                .input('City', sql.NVarChar(50), GetValue(adr.city))
                .input('CountryCode', sql.NVarChar(4), GetValue(adr.shortCountry))
                .execute('sp_gps_AddData_LocTracker', (error, result) => {
                    if (error != null) {
                        reject(error);
                    } else {
                        if (writeLog) {
                            logger.log.info('_______________________ car saved: ' + armData.sql_car.GpsName);
                        }
                        resolve(null);
                    }
                });
        } catch (error) {
            reject(error);
        }
    });
};

exports.update_Point_Status = function (data) {
    return new Promise(function (resolve, reject) {
        try {
            if (db.pool.connected === false) {
                if (db.pool.connecting === false) {
                    db.reconnect();
                    throw new Error('update_Point_Status. Connection is closed. Start reconnect');
                } else {
                    throw new Error('update_Point_Status. Connection is closed. Reconnecting');
                }
            }
            const sqlQuery = new sql.Request(db.pool);
            sqlQuery
                .input('PointId', sql.NVarChar(150), data.PointId)
                .input('Date', sql.NVarChar(100), dateToSQLStr(data.Date))
                .input('Type', sql.Int, data.Type)
                .input('LocTrackerID', sql.NVarChar(50), data.TaskID)
                .execute('sp_loctr_upd_status', (error, result) => {
                    if (error != null) {
                        reject(error);
                    } else {
                        resolve(null);
                    }
                });
        } catch (error) {
            reject(error);
        }
    });
};

exports.save_locTracker_Position = function (data, armData, adr) {
    return new Promise(function (resolve, reject) {
        try {
            if (db.pool.connected === false) {
                if (db.pool.connecting === false) {
                    db.reconnect();
                    throw new Error('save_locTracker_Position. Connection is closed. Start reconnect');
                } else {
                    throw new Error('save_locTracker_Position. Connection is closed. Reconnecting');
                }
            }

            const sqlQuery = new sql.Request(db.pool);
            sqlQuery
                .input('CarId', sql.UniqueIdentifier, armData.sql_car.CarID)
                .input('Place', sql.NVarChar(500), adr.fulladdress)
                .input('Date', sql.NVarChar(100), dateToSQLStr(new Date()))
                .input('Latitude', sql.Float, data.lat)
                .input('Longitude', sql.Float, data.lng)
                .input('CountryCode', sql.Int, 0)
                .input('Mileage', sql.Float, data.odometerValue)
                .input('Country', sql.NVarChar(50), adr.country)
                .input('City', sql.NVarChar(50), adr.city)
                .input('CityShortName', sql.NVarChar(50), adr.shortCountry)
                .execute('sp_gpsProviders_SaveCarsCurrentPosition', (error, result) => {
                    if (error != null) {
                        reject(error);
                    } else {
                        resolve(null);
                    }
                });
        } catch (error) {
            reject(error);
        }
    });
};

exports.save_driver_message = function (transData) {
    return new Promise(function (resolve, reject) {
        try {
            const procName = 'sp_mob_ins_MessFromLocTracker';
            const packetIndex = transData.Date;
            const sqlQuery = new sql.Request(db.pool);
            sqlQuery
                .input('CarDeviceId', sql.NVarChar(100), transData.deviceNumber)
                .input('Message', sql.NVarChar(3000), 'Файл пока не скачан. Ожидайте.')
                .input('PathToFile', sql.NVarChar(3000), transData.fileId)
                .input('PackIndexFromPhone', sql.BigInt, packetIndex)
                .input('DatePack', sql.NVarChar(255), dateToSQLStr(packetIndex))
                .execute(procName, (err, result) => {
                    if (err) {
                        logger.log.error('save_driver_message: ' + err.message);
                        logger.dev_log('save_driver_message: ' + err.message);
                        reject(err);
                    } else {
                        resolve(null);
                    }
                });
        } catch (e) {
            logger.log.error('save_driver_message: ' + e.message);
            logger.dev_log('save_driver_message: ' + e.message);
            reject(e);
        }
    });
};

exports.update_driver_message = function (fileId, fileName) {
    return new Promise(function (resolve, reject) {
        try {
            const procName = 'sp_mob_upd_FileId';
            logger.log.info('процедура апдейта');
            const sqlQuery = new sql.Request(db.pool);
            sqlQuery
                .input('FileId', sql.NVarChar(200), fileId)
                .input('PathPicture', sql.NVarChar(3000), fileName)
                .execute(procName, (err, result) => {
                    if (err) {
                        logger.log.error('update_driver_message: ' + err.message);
                        logger.dev_log('update_driver_message: ' + err.message);
                        reject(err);
                    } else {
                        resolve(null);
                    }
                });
        } catch (e) {
            logger.log.error('update_driver_message: ' + e.message);
            logger.dev_log('update_driver_message: ' + e.message);
            reject(e);
        }
    });
};

exports.save_CarsInfo = function (armData) {
    return new Promise(function (resolve, reject) {
        try {
            if (db.pool.connected === false) {
                if (db.pool.connecting === false) {
                    db.reconnect();
                    throw new Error('save_CarsInfo. Connection is closed. Start reconnect');
                } else {
                    throw new Error('save_CarsInfo. Connection is closed. Reconnecting');
                }
            }

            const sqlQuery = new sql.Request(db.pool);
            sqlQuery
                .input('CarId', sql.UniqueIdentifier, armData.sql_car.CarID)
                .input('DeviceNumber', sql.NVarChar(255), armData.carTrailer)
                .input('DriverName', sql.NVarChar(512), armData.driver)
                .input('WorkStart', sql.NVarChar(100), dateToSQLStr(GetValue(armData.workStart)))
                .input('WorkEnd', sql.NVarChar(100), dateToSQLStr(GetValue(armData.workEnd)))      
                .input('DistanceToTask', sql.Float, armData.distance)
                .input('DriveTime', sql.NVarChar(512), secondsToDhms(armData.driveTime))
                .input('TaskId', sql.NVarChar(255), armData.taskId)
                .execute('sp_node_upd_LoctrackerCars', (error, result) => {
                    if (error != null) {
                        reject(error);
                    } else {
                        resolve(null);
                    }
                });
        } catch (error) {
            reject(error);
        }
    });
};

exports.save_CarsGroup = function (armData) {
    return new Promise(function (resolve, reject) {
        try {
            if (db.pool.connected === false) {
                if (db.pool.connecting === false) {
                    db.reconnect();
                    throw new Error('save_CarsGroup. Connection is closed. Start reconnect');
                } else {
                    throw new Error('save_CarsGroup. Connection is closed. Reconnecting');
                }
            }

            const sqlQuery = new sql.Request(db.pool);
            sqlQuery
                .input('ID', sql.UniqueIdentifier, armData.sql_car.CarID)
                .input('GroupName', sql.NVarChar(255), armData.groupName)
                .execute('sp_car_upd_GroupLoctracker', (error, result) => {
                    if (error != null) {
                        reject(error);
                    } else {
                        resolve(null);
                    }
                });
        } catch (error) {
            reject(error);
        }
    });
};
