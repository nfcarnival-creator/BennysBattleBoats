// Battleship game script - Combined Grid Interface
let playerBoard, enemyBoard, statusText, playerBoardCard;

const letters = ['A','B','C','D','E','F','G','H','I','J'];
const numbers = ['1','2','3','4','5','6','7','8','9','10'];

const ships = [
    { id: 'destroyer', label: 'Destroyer', length: 2, placed: false, sunk: false, coords: [] },
    { id: 'cruiser1', label: 'Cruiser', length: 3, placed: false, sunk: false, coords: [] },
    { id: 'cruiser2', label: 'Cruiser', length: 3, placed: false, sunk: false, coords: [] },
    { id: 'battleship', label: 'Battleship', length: 4, placed: false, sunk: false, coords: [] },
    { id: 'carrier', label: 'Carrier', length: 5, placed: false, sunk: false, coords: [] }
];

let playerCells = [];
let enemyCells = [];
let currentShipIndex = 0;
let placementOrientation = 'horizontal';
let gameStarted = false;
let playerTurn = true;
let enemyShips = [];
let awaitingEnemy = false;
let movingShip = false;

// AI targeting state
let aiTargetQueue = [];  // Queue of cells to try next
let aiHitStack = [];     // Stack of unsunk hits to track ship direction

function updateTurnIndicator() {
    const indicator = document.getElementById('turnIndicator');
    if (!indicator) return;
    
    if (!gameStarted) {
        indicator.textContent = '';
        indicator.className = 'turn-indicator';
        return;
    }
    
    if (playerTurn && !awaitingEnemy) {
        indicator.textContent = '🎯 Your Turn';
        indicator.className = 'turn-indicator player-turn';
    } else {
        indicator.textContent = '💣 Enemy Turn';
        indicator.className = 'turn-indicator enemy-turn';
    }
}

function createGrid(container, isPlayer) {
    container.innerHTML = '';
    for (let row = -1; row < 10; row++) {
        for (let col = -1; col < 10; col++) {
            const cell = document.createElement('div');
            if (row === -1 && col === -1) {
                cell.className = 'grid-label';
                cell.textContent = '';
            } else if (row === -1) {
                cell.className = 'grid-label';
                cell.textContent = numbers[col];
            } else if (col === -1) {
                cell.className = 'grid-label';
                cell.textContent = letters[row];
            } else {
                cell.className = 'grid-cell';
                cell.dataset.row = row;
                cell.dataset.col = col;
                if (isPlayer) cell.addEventListener('click', () => handlePlayerGridClick(row, col));
            }
            container.appendChild(cell);
        }
    }
}

function initBoardArrays() {
    playerCells = Array.from({ length: 10 }, () => Array.from({ length: 10 }, () => ({ occupied: false, hit: false, miss: false }))); 
    enemyCells = Array.from({ length: 10 }, () => Array.from({ length: 10 }, () => ({ occupied: false, hit: false, miss: false })));
}

function renderBoards() {
    if (!playerBoard) return;
    const playerTiles = playerBoard.querySelectorAll('.grid-cell');
    playerTiles.forEach(tile => {
        const row = Number(tile.dataset.row);
        const col = Number(tile.dataset.col);
        const p = playerCells[row][col];
        const e = (enemyCells && enemyCells[row]) ? enemyCells[row][col] : null;
        
        // Clear previous classes
        tile.classList.remove('occupied', 'selected-ship', 'player-hit', 'enemy-hit', 'player-miss');
        
        tile.classList.toggle('occupied', !!p.occupied);
        tile.classList.toggle('player-hit', !!(p.hit || p.miss));
        tile.classList.toggle('enemy-hit', !!(e && e.hit));
        tile.classList.toggle('player-miss', !!(e && e.miss));
        
        // Highlight selected ship during placement phase
        if (!gameStarted) {
            const currentShip = ships[currentShipIndex];
            if (currentShip && currentShip.placed) {
                const isPartOfSelected = currentShip.coords.some(c => c.row === row && c.col === col);
                tile.classList.toggle('selected-ship', isPartOfSelected);
            }
        }
    });
}

function updateShipDisplay() {
    const ship = ships[currentShipIndex];
    const nameEl = document.getElementById('currentShipName');
    const graphicEl = document.getElementById('currentShipGraphic');
    
    if (nameEl) nameEl.textContent = `${ship.label} (${ship.length})`;
    
    if (graphicEl) {
        const orientClass = placementOrientation === 'vertical' ? 'vertical' : '';
        graphicEl.className = `current-ship-graphic ${orientClass}`;
        let html = '';
        for (let i = 0; i < ship.length; i++) {
            html += '<div class="ship-cell"></div>';
        }
        graphicEl.innerHTML = html;
    }
}

function cycleShip(direction) {
    currentShipIndex += direction;
    if (currentShipIndex < 0) currentShipIndex = ships.length - 1;
    if (currentShipIndex >= ships.length) currentShipIndex = 0;
    
    // Get orientation from current ship if placed
    const ship = ships[currentShipIndex];
    if (ship.placed && ship.coords.length > 1) {
        const isHorizontal = ship.coords[0].row === ship.coords[1].row;
        placementOrientation = isHorizontal ? 'horizontal' : 'vertical';
    }
    
    updateShipDisplay();
    renderBoards();
    updateStatus(`Selected: ${ship.label}. Click grid to reposition or rotate.`);
}

function rotateCurrentShip() {
    const ship = ships[currentShipIndex];
    
    if (ship.placed) {
        // Rotate placed ship
        if (rotatePlacedShip(ship)) {
            // Update orientation display
            const isHorizontal = ship.coords[0].row === ship.coords[1].row;
            placementOrientation = isHorizontal ? 'horizontal' : 'vertical';
            updateShipDisplay();
            renderBoards();
            updateStatus(`Rotated ${ship.label}.`);
        } else {
            updateStatus(`Cannot rotate ${ship.label} - not enough space.`);
        }
    } else {
        // Just toggle orientation for next placement
        placementOrientation = placementOrientation === 'horizontal' ? 'vertical' : 'horizontal';
        updateShipDisplay();
    }
}

function rotatePlacedShip(ship) {
    if (!ship.placed) return false;
    const horizontal = ship.coords.every(coord => coord.row === ship.coords[0].row);
    const orientation = horizontal ? 'vertical' : 'horizontal';
    const anchor = ship.coords.reduce((best, coord) => {
        if (!best) return coord;
        if (coord.row < best.row || (coord.row === best.row && coord.col < best.col)) return coord;
        return best;
    }, null);
    
    // Clear current position
    ship.coords.forEach(coord => { playerCells[coord.row][coord.col].occupied = false; });
    
    const origin = getPlacementOrigin(anchor.row, anchor.col, ship.length, orientation);
    if (!canPlaceShip(origin.row, origin.col, ship.length, orientation)) {
        // Restore original position
        ship.coords.forEach(coord => { playerCells[coord.row][coord.col].occupied = true; });
        return false;
    }
    
    const rotatedCoords = [];
    for (let offset = 0; offset < ship.length; offset++) {
        const r = orientation === 'vertical' ? origin.row + offset : origin.row;
        const c = orientation === 'horizontal' ? origin.col + offset : origin.col;
        playerCells[r][c].occupied = true;
        rotatedCoords.push({ row: r, col: c, hit: false });
    }
    ship.coords = rotatedCoords;
    return true;
}

function updateStatus(message) {
    if (statusText) statusText.textContent = message;
}

function getCellLabel(row, col) { return `${letters[row]}${numbers[col]}`; }

function getPlacementOrigin(row, col, shipLength, orientation) {
    if (orientation === 'horizontal') return { row, col: Math.min(col, 10 - shipLength) };
    return { row: Math.min(row, 10 - shipLength), col };
}

function canPlaceShip(row, col, shipLength, orientation, excludeShipId = null) {
    const origin = getPlacementOrigin(row, col, shipLength, orientation);
    const rowMax = orientation === 'vertical' ? origin.row + shipLength - 1 : origin.row;
    const colMax = orientation === 'horizontal' ? origin.col + shipLength - 1 : origin.col;
    if (rowMax > 9 || colMax > 9) return false;
    
    for (let offset = 0; offset < shipLength; offset++) {
        const r = orientation === 'vertical' ? origin.row + offset : origin.row;
        const c = orientation === 'horizontal' ? origin.col + offset : origin.col;
        if (playerCells[r][c].occupied) {
            // Check if this cell belongs to the ship we're moving
            if (excludeShipId) {
                const excludeShip = ships.find(s => s.id === excludeShipId);
                if (excludeShip && excludeShip.coords.some(coord => coord.row === r && coord.col === c)) {
                    continue; // Allow overlap with self
                }
            }
            return false;
        }
    }
    return true;
}

function placeShipAt(row, col) {
    const ship = ships[currentShipIndex];
    
    // Clear current position if placed
    if (ship.placed) {
        ship.coords.forEach(coord => { playerCells[coord.row][coord.col].occupied = false; });
        ship.coords = [];
        ship.placed = false;
    }
    
    const origin = getPlacementOrigin(row, col, ship.length, placementOrientation);
    if (!canPlaceShip(origin.row, origin.col, ship.length, placementOrientation)) {
        updateStatus('Cannot place here - collision or out of bounds.');
        return false;
    }
    
    const coords = [];
    for (let offset = 0; offset < ship.length; offset++) {
        const r = placementOrientation === 'vertical' ? origin.row + offset : origin.row;
        const c = placementOrientation === 'horizontal' ? origin.col + offset : origin.col;
        playerCells[r][c].occupied = true;
        coords.push({ row: r, col: c, hit: false });
    }
    ship.placed = true;
    ship.coords = coords;
    
    renderBoards();
    updateStatus(`Placed ${ship.label}. Use arrows to select another ship.`);
    return true;
}

function randomizeAllShips() {
    // Clear all placements
    ships.forEach(s => {
        if (s.placed) {
            s.coords.forEach(coord => { playerCells[coord.row][coord.col].occupied = false; });
        }
        s.placed = false;
        s.sunk = false;
        s.coords = [];
    });
    
    // Randomize each ship
    ships.forEach(ship => {
        let placed = false;
        let attempts = 0;
        while (!placed && attempts < 2000) {
            attempts++;
            const orientation = Math.random() < 0.5 ? 'horizontal' : 'vertical';
            const startRow = Math.floor(Math.random() * 10);
            const startCol = Math.floor(Math.random() * 10);
            
            const origin = getPlacementOrigin(startRow, startCol, ship.length, orientation);
            if (!canPlaceShip(origin.row, origin.col, ship.length, orientation)) continue;
            
            const coords = [];
            for (let offset = 0; offset < ship.length; offset++) {
                const r = orientation === 'vertical' ? origin.row + offset : origin.row;
                const c = orientation === 'horizontal' ? origin.col + offset : origin.col;
                playerCells[r][c].occupied = true;
                coords.push({ row: r, col: c, hit: false });
            }
            ship.placed = true;
            ship.coords = coords;
            placed = true;
        }
    });
    
    // Update display for current ship
    const ship = ships[currentShipIndex];
    if (ship.placed && ship.coords.length > 1) {
        const isHorizontal = ship.coords[0].row === ship.coords[1].row;
        placementOrientation = isHorizontal ? 'horizontal' : 'vertical';
    }
    
    movingShip = false;
    updateShipDisplay();
    renderBoards();
    updateStatus('Ships randomized! Click a ship to modify.');
}

function findShipAtCell(row, col) {
    for (let i = 0; i < ships.length; i++) {
        const ship = ships[i];
        if (ship.placed && ship.coords.some(c => c.row === row && c.col === col)) {
            return i;
        }
    }
    return -1;
}

function handlePlayerGridClick(row, col) {
    if (!gameStarted) {
        // Placement phase
        if (movingShip) {
            // We're in move mode - place the ship here
            placeShipAt(row, col);
            movingShip = false;
            updateStatus(`Placed ${ships[currentShipIndex].label}. Click a ship to modify.`);
            return;
        }
        
        const clickedShipIndex = findShipAtCell(row, col);
        
        if (clickedShipIndex !== -1) {
            // Clicked on a ship - select it and show modal
            currentShipIndex = clickedShipIndex;
            const ship = ships[currentShipIndex];
            
            // Update orientation based on ship's current orientation
            if (ship.coords.length > 1) {
                const isHorizontal = ship.coords[0].row === ship.coords[1].row;
                placementOrientation = isHorizontal ? 'horizontal' : 'vertical';
            }
            
            updateShipDisplay();
            renderBoards();
            showShipActionModal(ship);
        } else {
            // Clicked on empty cell - do nothing unless moving
            updateStatus('Click on a ship to select it.');
        }
    } else {
        // Game phase - fire at enemy
        fireAtEnemy(row, col);
    }
}

function showShipActionModal(ship) {
    const modal = document.getElementById('shipActionModal');
    const title = document.getElementById('shipActionTitle');
    const preview = document.getElementById('shipActionPreview');
    
    if (title) title.textContent = ship.label;
    
    if (preview) {
        const isHorizontal = ship.coords.length > 1 && ship.coords[0].row === ship.coords[1].row;
        const orientClass = isHorizontal ? '' : 'vertical';
        let html = `<div class="ship-graphic ${orientClass}">`;
        for (let i = 0; i < ship.length; i++) {
            html += '<div class="ship-cell"></div>';
        }
        html += '</div>';
        preview.innerHTML = html;
    }
    
    if (modal) modal.style.display = 'flex';
}

function hideShipActionModal() {
    const modal = document.getElementById('shipActionModal');
    if (modal) modal.style.display = 'none';
}

function rotateFromModal() {
    rotateCurrentShip();
    // Update preview in modal
    const ship = ships[currentShipIndex];
    const preview = document.getElementById('shipActionPreview');
    if (preview && ship.placed) {
        const isHorizontal = ship.coords[0].row === ship.coords[1].row;
        const orientClass = isHorizontal ? '' : 'vertical';
        let html = `<div class="ship-graphic ${orientClass}">`;
        for (let i = 0; i < ship.length; i++) {
            html += '<div class="ship-cell"></div>';
        }
        html += '</div>';
        preview.innerHTML = html;
    }
    renderBoards();
}

function moveFromModal() {
    hideShipActionModal();
    movingShip = true;
    updateStatus(`Click where to place ${ships[currentShipIndex].label}.`);
}

function startGame() {
    // Check all ships are placed
    const allPlaced = ships.every(s => s.placed);
    if (!allPlaced) {
        updateStatus('Place all ships before starting!');
        return;
    }
    
    gameStarted = true;
    playerTurn = true;
    
    // Generate enemy fleet
    generateEnemyFleet();
    
    // Hide ship controls and menu buttons
    const shipControls = document.getElementById('shipControls');
    const menuButtons = document.getElementById('menuButtons');
    if (shipControls) shipControls.classList.add('hidden');
    if (menuButtons) menuButtons.classList.add('hidden');
    
    renderBoards();
    updateTurnIndicator();
    updateStatus('Game started! Click to fire at enemy fleet.');
}

function generateEnemyFleet() {
    enemyShips = [];
    enemyCells = Array.from({ length: 10 }, () => Array.from({ length: 10 }, () => ({ occupied: false, hit: false, miss: false })));
    
    const specs = ships.map(s => ({ id: s.id, label: s.label, length: s.length }));
    specs.forEach(spec => {
        let placed = false;
        while (!placed) {
            const orientation = Math.random() < 0.5 ? 'horizontal' : 'vertical';
            const startRow = Math.floor(Math.random() * 10);
            const startCol = Math.floor(Math.random() * 10);
            const rowMax = orientation === 'vertical' ? startRow + spec.length - 1 : startRow;
            const colMax = orientation === 'horizontal' ? startCol + spec.length - 1 : startCol;
            if (rowMax > 9 || colMax > 9) continue;
            
            let canPlace = true;
            for (let offset = 0; offset < spec.length; offset++) {
                const r = orientation === 'vertical' ? startRow + offset : startRow;
                const c = orientation === 'horizontal' ? startCol + offset : startCol;
                if (enemyCells[r][c].occupied) { canPlace = false; break; }
            }
            if (!canPlace) continue;
            
            const coords = [];
            for (let offset = 0; offset < spec.length; offset++) {
                const r = orientation === 'vertical' ? startRow + offset : startRow;
                const c = orientation === 'horizontal' ? startCol + offset : startCol;
                enemyCells[r][c].occupied = true;
                coords.push({ row: r, col: c, hit: false });
            }
            enemyShips.push({ id: spec.id, label: spec.label, length: spec.length, coords, sunk: false });
            placed = true;
        }
    });
}

function fireAtEnemy(row, col) {
    if (!gameStarted) return;
    if (!playerTurn || awaitingEnemy) return;
    
    const cell = enemyCells[row][col];
    if (cell.hit || cell.miss) return;
    
    playerTurn = false;
    awaitingEnemy = true;
    updateTurnIndicator();
    
    const targetLabel = getCellLabel(row, col);
    if (cell.occupied) {
        cell.hit = true;
        markEnemyShipHit(row, col);
        if (playerBoard) {
            const pTile = playerBoard.querySelector(`.grid-cell[data-row="${row}"][data-col="${col}"]`);
            if (pTile) pTile.classList.add('enemy-hit');
        }
    } else {
        cell.miss = true;
        if (playerBoard) {
            const pTile = playerBoard.querySelector(`.grid-cell[data-row="${row}"][data-col="${col}"]`);
            if (pTile) pTile.classList.add('player-miss');
        }
    }
    
    renderBoards();
    
    if (checkWinCondition()) {
        awaitingEnemy = false;
        return;
    }
    
    updateStatus('Enemy is aiming...');
    setTimeout(enemyFire, 1000);
}

function markEnemyShipHit(row, col) {
    enemyShips.forEach(ship => {
        ship.coords.forEach(coord => {
            if (coord.row === row && coord.col === col) coord.hit = true;
        });
        if (!ship.sunk && ship.coords.every(c => c.hit)) {
            ship.sunk = true;
            // Mark all ship cells as sunk (change circles to Xs)
            ship.coords.forEach(coord => {
                if (playerBoard) {
                    const tile = playerBoard.querySelector(`.grid-cell[data-row="${coord.row}"][data-col="${coord.col}"]`);
                    if (tile) tile.classList.add('enemy-sunk');
                }
            });
            // Show sunk toast
            showSunkToast(`You sank the enemy ${ship.label}!`);
        }
    });
}

function showSunkToast(message, isEnemySunk = false) {
    const toast = document.getElementById('sunkToast');
    if (!toast) return;
    
    toast.textContent = message;
    toast.classList.remove('enemy-sunk-toast');
    if (isEnemySunk) {
        toast.classList.add('enemy-sunk-toast');
    }
    toast.classList.add('show');
    
    setTimeout(() => {
        toast.classList.remove('show');
    }, 2000);
}

function checkWinCondition() {
    const allSunk = enemyShips.length > 0 && enemyShips.every(ship => ship.coords.every(c => c.hit));
    if (allSunk) {
        gameStarted = false;
        updateTurnIndicator();
        showGameOverModal('Victory!', 'You sank the enemy fleet!');
        return true;
    }
    return false;
}

function markPlayerShipHit(row, col) {
    for (const ship of ships) {
        for (const coord of ship.coords) {
            if (coord.row === row && coord.col === col) {
                coord.hit = true;
                if (!ship.sunk && ship.coords.every(p => p.hit)) {
                    ship.sunk = true;
                    showSunkToast(`The enemy sank your ${ship.label}!`, true);
                }
                return;
            }
        }
    }
}

function checkLoseCondition() {
    const allSunk = ships.every(ship => ship.sunk);
    if (allSunk) {
        gameStarted = false;
        updateTurnIndicator();
        showGameOverModal('Defeat!', 'The enemy sank your fleet.');
        return true;
    }
    return false;
}

function showGameOverModal(title, message) {
    const modal = document.getElementById('gameOverModal');
    const titleEl = document.getElementById('gameOverTitle');
    const messageEl = document.getElementById('gameOverMessage');
    
    if (titleEl) {
        titleEl.textContent = title;
        // Set color based on win/lose
        if (title.includes('Victory')) {
            titleEl.style.color = '#2ecc40';
            titleEl.style.textShadow = '0 0 20px rgba(46, 204, 64, 0.6)';
        } else {
            titleEl.style.color = '#f25042';
            titleEl.style.textShadow = '0 0 20px rgba(242, 80, 66, 0.6)';
        }
    }
    if (messageEl) messageEl.textContent = message;
    if (modal) modal.style.display = 'flex';
    
    // After 3 seconds, hide modal and reset to main menu
    setTimeout(() => {
        if (modal) modal.style.display = 'none';
        resetForNewGame();
    }, 3000);
}

function enemyFire() {
    let row, col;
    
    // Smart targeting: if we have targets queued, use them
    if (aiTargetQueue.length > 0) {
        // Find a valid target from the queue
        let foundTarget = false;
        while (aiTargetQueue.length > 0 && !foundTarget) {
            const target = aiTargetQueue.shift();
            row = target.row;
            col = target.col;
            // Check if this cell is valid and not already fired upon
            if (row >= 0 && row < 10 && col >= 0 && col < 10 &&
                !playerCells[row][col].hit && !playerCells[row][col].miss) {
                foundTarget = true;
            }
        }
        // If no valid target found in queue, fall back to random
        if (!foundTarget) {
            do {
                row = Math.floor(Math.random() * 10);
                col = Math.floor(Math.random() * 10);
            } while (playerCells[row][col].hit || playerCells[row][col].miss);
        }
    } else {
        // Hunt mode: fire randomly
        do {
            row = Math.floor(Math.random() * 10);
            col = Math.floor(Math.random() * 10);
        } while (playerCells[row][col].hit || playerCells[row][col].miss);
    }
    
    if (playerCells[row][col].occupied) {
        playerCells[row][col].hit = true;
        aiHitStack.push({ row, col });
        
        // Add adjacent cells to target queue (prioritize based on existing hits)
        addAdjacentTargets(row, col);
        
        markPlayerShipHit(row, col);
        if (playerBoard) {
            const pTile = playerBoard.querySelector(`.grid-cell[data-row="${row}"][data-col="${col}"]`);
            if (pTile) pTile.classList.add('player-hit');
        }
        
        // Check if a ship was sunk and clear those hits from the stack
        cleanupSunkShipHits();
    } else {
        playerCells[row][col].miss = true;
        if (playerBoard) {
            const pTile = playerBoard.querySelector(`.grid-cell[data-row="${row}"][data-col="${col}"]`);
            if (pTile) pTile.classList.add('player-hit');
        }
    }
    
    renderBoards();
    awaitingEnemy = false;
    
    if (!checkLoseCondition()) {
        playerTurn = true;
        updateTurnIndicator();
        updateStatus('Your turn - click to fire!');
    }
}

function addAdjacentTargets(row, col) {
    const directions = [
        { dr: -1, dc: 0 },  // up
        { dr: 1, dc: 0 },   // down
        { dr: 0, dc: -1 },  // left
        { dr: 0, dc: 1 }    // right
    ];
    
    // Check if we have multiple hits in a line to determine direction
    const hitDirection = getHitDirection();
    
    // If we know the direction, prioritize cells in that direction
    if (hitDirection) {
        // Add cells in the determined direction first (at front of queue)
        const priorityTargets = [];
        const otherTargets = [];
        
        for (const dir of directions) {
            const newRow = row + dir.dr;
            const newCol = col + dir.dc;
            
            if (newRow >= 0 && newRow < 10 && newCol >= 0 && newCol < 10 &&
                !playerCells[newRow][newCol].hit && !playerCells[newRow][newCol].miss) {
                
                // Check if this direction matches our hit pattern
                if ((hitDirection === 'horizontal' && dir.dr === 0) ||
                    (hitDirection === 'vertical' && dir.dc === 0)) {
                    priorityTargets.push({ row: newRow, col: newCol });
                } else {
                    otherTargets.push({ row: newRow, col: newCol });
                }
            }
        }
        
        // Add priority targets first, then others
        aiTargetQueue = [...priorityTargets, ...aiTargetQueue, ...otherTargets];
    } else {
        // No direction known yet, add all adjacent cells
        for (const dir of directions) {
            const newRow = row + dir.dr;
            const newCol = col + dir.dc;
            
            if (newRow >= 0 && newRow < 10 && newCol >= 0 && newCol < 10 &&
                !playerCells[newRow][newCol].hit && !playerCells[newRow][newCol].miss &&
                !aiTargetQueue.some(t => t.row === newRow && t.col === newCol)) {
                aiTargetQueue.push({ row: newRow, col: newCol });
            }
        }
    }
}

function getHitDirection() {
    if (aiHitStack.length < 2) return null;
    
    // Check if hits are in a line
    const rows = aiHitStack.map(h => h.row);
    const cols = aiHitStack.map(h => h.col);
    
    const sameRow = rows.every(r => r === rows[0]);
    const sameCol = cols.every(c => c === cols[0]);
    
    if (sameRow && !sameCol) return 'horizontal';
    if (sameCol && !sameRow) return 'vertical';
    
    return null;
}

function cleanupSunkShipHits() {
    // Check each ship to see if it was just sunk
    for (const ship of ships) {
        if (ship.sunk) {
            // Remove this ship's coordinates from the hit stack
            aiHitStack = aiHitStack.filter(hit => {
                return !ship.coords.some(coord => 
                    coord.row === hit.row && coord.col === hit.col
                );
            });
        }
    }
    
    // If all tracked hits were from sunk ships, clear the target queue too
    if (aiHitStack.length === 0) {
        aiTargetQueue = [];
    }
}

function showPlayAgain() {
    const shipControls = document.getElementById('shipControls');
    const menuButtons = document.getElementById('menuButtons');
    if (shipControls) {
        shipControls.classList.remove('hidden');
    }
    if (menuButtons) {
        menuButtons.classList.remove('hidden');
        const startBtn = document.getElementById('startGameBtn');
        if (startBtn) startBtn.textContent = 'Play Again';
    }
}

function resetForNewGame() {
    ships.forEach(ship => {
        ship.placed = false;
        ship.sunk = false;
        ship.coords = [];
    });
    enemyShips = [];
    gameStarted = false;
    playerTurn = true;
    awaitingEnemy = false;
    movingShip = false;
    currentShipIndex = 0;
    placementOrientation = 'horizontal';
    
    // Reset AI targeting state
    aiTargetQueue = [];
    aiHitStack = [];
    
    initBoardArrays();
    createGrid(playerBoard, true);
    randomizeAllShips();
    
    const shipControls = document.getElementById('shipControls');
    const menuButtons = document.getElementById('menuButtons');
    if (shipControls) shipControls.classList.remove('hidden');
    if (menuButtons) menuButtons.classList.remove('hidden');
    
    const startBtn = document.getElementById('startGameBtn');
    if (startBtn) startBtn.textContent = 'Start Game';
    
    updateTurnIndicator();
    updateStatus('Ships randomized! Click a ship to modify.');
}

// Initialize on DOM ready
document.addEventListener('DOMContentLoaded', () => {
    playerBoard = document.getElementById('playerBoard');
    playerBoardCard = document.getElementById('playerBoardCard');
    statusText = document.getElementById('statusText');
    enemyBoard = document.getElementById('enemyBoard');
    
    // Button handlers
    const randomizeBtn = document.getElementById('randomizeBtn');
    const startGameBtn = document.getElementById('startGameBtn');
    
    // Modal button handlers
    const rotateShipModalBtn = document.getElementById('rotateShipModalBtn');
    const moveShipModalBtn = document.getElementById('moveShipModalBtn');
    const cancelShipModalBtn = document.getElementById('cancelShipModalBtn');
    
    if (randomizeBtn) randomizeBtn.addEventListener('click', randomizeAllShips);
    if (rotateShipModalBtn) rotateShipModalBtn.addEventListener('click', rotateFromModal);
    if (moveShipModalBtn) moveShipModalBtn.addEventListener('click', moveFromModal);
    if (cancelShipModalBtn) cancelShipModalBtn.addEventListener('click', hideShipActionModal);
    if (startGameBtn) startGameBtn.addEventListener('click', () => {
        if (gameStarted) {
            // Play Again was clicked
            resetForNewGame();
        } else {
            startGame();
        }
    });
    
    // Hide enemy board column
    const enemyBoardCard = document.getElementById('enemyBoardCard');
    if (enemyBoardCard && enemyBoardCard.parentElement) {
        enemyBoardCard.parentElement.style.display = 'none';
    }
    
    // Initial setup
    initBoardArrays();
    createGrid(playerBoard, true);
    if (enemyBoard) createGrid(enemyBoard, false);
    
    // Randomize ships on load
    randomizeAllShips();
    
    updateShipDisplay();
    updateStatus('Ships randomized! Click a ship to modify.');
});
