const express = require('express');
const mysql = require('mysql2/promise');
const cors = require('cors');

const app = express();
app.use(cors()); // Allows your GitHub page to talk to this API
app.use(express.json()); // Allows the server to read JSON data

// --- !! FILL IN YOUR DATABASE DETAILS FROM RAILWAY !! ---
// Use the variables from your Railway "Credentials" or "Variables" tab
const dbConfig = {
    host: process.env.MYSQLHOST,
    user: process.env.MYSQLUSER,
    password: process.env.MYSQLPASSWORD,
    database: process.env.MYSQLDATABASE,
    port: process.env.MYSQLPORT
};

// Function to get the next list number
async function getNextListNumber() {
    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        const [rows] = await connection.execute(
            "SELECT listNumber FROM lists ORDER BY id DESC LIMIT 1"
        );
        
        if (rows.length === 0) {
            return 'OLPL/LOG/001'; // Start from 1
        }
        
        const lastListNumber = rows[0].listNumber;
        const lastNumber = parseInt(lastListNumber.split('/')[2]);
        const nextNumber = lastNumber + 1;
        return `OLPL/LOG/${String(nextNumber).padStart(3, '0')}`;
        
    } finally {
        if (connection) await connection.end();
    }
}

// === API ENDPOINTS ===

// GET: Get the next available list number
app.get('/api/next-list-number', async (req, res) => {
    try {
        const nextListNumber = await getNextListNumber();
        res.json({ listNumber: nextListNumber });
    } catch (error) {
        console.error('Error fetching next list number:', error);
        res.status(500).json({ error: 'Database error' });
    }
});

// POST: Save a new list and its logs
app.post('/api/save-list', async (req, res) => {
    const { listData, logsData } = req.body;
    
    if (!listData || !logsData || logsData.length === 0) {
        return res.status(400).json({ error: 'Missing data' });
    }

    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        await connection.beginTransaction();

        // 1. Insert the main list
        const [listResult] = await connection.execute(
            `INSERT INTO lists (listNumber, listDate, partyName, vehicleNumber, productType, totalCFT, totalCBM, totalPCS) 
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                listData.listNumber, listData.date, listData.partyName, 
                listData.vehicleNumber, listData.productType, listData.totalCFT, 
                listData.totalCBM, listData.totalPCS
            ]
        );
        
        const newListId = listResult.insertId;

        // 2. Insert all the logs
        const logValues = logsData.map(log => 
            [newListId, log.srNo, log.length, log.allowance, log.girth, log.cft]
        );
        
        // Using a single bulk insert query for efficiency
        await connection.query(
            'INSERT INTO logs (list_id, srNo, length, allowance, girth, cft) VALUES ?', 
            [logValues]
        );
        
        // 3. Commit the transaction
        await connection.commit();
        
        res.status(201).json({ success: true, listId: newListId, listNumber: listData.listNumber });

    } catch (error) {
        if (connection) await connection.rollback();
        console.error('Error saving list:', error);
        res.status(500).json({ error: 'Failed to save data' });
    } finally {
        if (connection) await connection.end();
    }
});

// GET: Get all saved lists (for the dashboard)
app.get('/api/lists', async (req, res) => {
    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        const [rows] = await connection.execute(
            "SELECT * FROM lists ORDER BY listDate DESC, id DESC"
        );
        res.json(rows);
    } catch (error) {
        console.error('Error fetching lists:', error);
        res.status(500).json({ error: 'Database error' });
    } finally {
        if (connection) await connection.end();
    }
});

// GET: Get a single list and all its logs (for editing/printing)
app.get('/api/list/:id', async (req, res) => {
    const { id } = req.params;
    let connection;
    try {
        connection = await mysql.createConnection(dbConfig);
        
        // Get list details
        const [listRows] = await connection.execute("SELECT * FROM lists WHERE id = ?", [id]);
        if (listRows.length === 0) {
            return res.status(404).json({ error: 'List not found' });
        }
        
        // Get log details
        const [logRows] = await connection.execute("SELECT * FROM logs WHERE list_id = ? ORDER BY srNo ASC", [id]);
        
        res.json({
            listData: listRows[0],
            logsData: logRows
        });
        
    } catch (error) {
        console.error('Error fetching list details:', error);
        res.status(500).json({ error: 'Database error' });
    } finally {
        if (connection) await connection.end();
    }
});

// ... (We will add PUT for editing and DELETE later if you need them) ...

// Start the server
const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on port ${PORT}`);
});