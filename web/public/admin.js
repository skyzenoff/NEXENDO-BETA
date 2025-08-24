// Admin dashboard functionality
let currentSection = 'users';

document.addEventListener('DOMContentLoaded', () => {
    initializeNavigation();
    loadSection('users');
});

function initializeNavigation() {
    const navLinks = document.querySelectorAll('.admin-nav-link');
    
    navLinks.forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            
            // Remove active class from all links
            navLinks.forEach(l => l.classList.remove('active'));
            
            // Add active class to clicked link
            link.classList.add('active');
            
            // Get section name from href
            const sectionName = link.getAttribute('href').substring(1);
            loadSection(sectionName);
        });
    });
}

function loadSection(sectionName) {
    // Hide all sections
    document.querySelectorAll('.admin-section').forEach(section => {
        section.classList.add('d-none');
    });
    
    // Show target section
    const targetSection = document.getElementById(`${sectionName}-section`);
    if (targetSection) {
        targetSection.classList.remove('d-none');
        currentSection = sectionName;
        
        // Load section-specific data
        switch (sectionName) {
            case 'users':
                loadUsers();
                break;
            case 'mario-kart':
                loadMarioKartData();
                break;
            case 'friends':
                loadFriendsData();
                break;
            case 'logs':
                loadLogs();
                break;
            case 'settings':
                loadSettings();
                break;
        }
    }
}

// Users Management
async function loadUsers() {
    try {
        const response = await fetch('/api/admin/users');
        const users = await response.json();
        
        const tbody = document.getElementById('users-table');
        
        if (users.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="6" class="text-center text-muted">
                        Aucun utilisateur trouvé
                    </td>
                </tr>
            `;
            return;
        }
        
        tbody.innerHTML = users.map(user => `
            <tr>
                <td>
                    <div class="d-flex align-items-center">
                        <i class="fas fa-user me-2"></i>
                        <div>
                            <strong>${escapeHtml(user.username)}</strong>
                            <div class="text-muted small">
                                <span class="badge bg-${user.isOnline ? 'success' : 'secondary'} me-1">
                                    ${user.isOnline ? 'En ligne' : 'Hors ligne'}
                                </span>
                                ${user.currentGame ? `<span class="badge bg-info">${escapeHtml(user.currentGame)}</span>` : ''}
                            </div>
                        </div>
                    </div>
                </td>
                <td><code>${user.principalId}</code></td>
                <td>${user.email || '<span class="text-muted">Non défini</span>'}</td>
                <td>
                    <span class="badge bg-${user.isOnline ? 'success' : 'secondary'}">
                        ${user.isOnline ? 'En ligne' : 'Hors ligne'}
                    </span>
                </td>
                <td>${formatDate(user.createdAt)}</td>
                <td>
                    <div class="btn-group btn-group-sm">
                        <button class="btn btn-outline-primary" onclick="viewUser(${user.id})">
                            <i class="fas fa-eye"></i>
                        </button>
                        <button class="btn btn-outline-warning" onclick="editUser(${user.id})">
                            <i class="fas fa-edit"></i>
                        </button>
                        <button class="btn btn-outline-danger" onclick="deleteUser(${user.id})">
                            <i class="fas fa-trash"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `).join('');
        
    } catch (error) {
        console.error('Error loading users:', error);
        showErrorAlert('Erreur lors du chargement des utilisateurs');
    }
}

async function createUser() {
    try {
        const username = document.getElementById('new-username').value;
        const email = document.getElementById('new-email').value;
        const password = document.getElementById('new-password').value;
        
        if (!username || !email || !password) {
            showErrorAlert('Tous les champs sont requis');
            return;
        }
        
        const response = await fetch('/api/admin/users', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                username,
                email,
                password
            })
        });
        
        if (response.ok) {
            // Close modal
            const modal = bootstrap.Modal.getInstance(document.getElementById('createUserModal'));
            modal.hide();
            
            // Clear form
            document.getElementById('create-user-form').reset();
            
            // Reload users
            await loadUsers();
            
            showSuccessAlert('Utilisateur créé avec succès');
        } else {
            const error = await response.text();
            showErrorAlert(`Erreur lors de la création: ${error}`);
        }
        
    } catch (error) {
        console.error('Error creating user:', error);
        showErrorAlert('Erreur lors de la création de l\'utilisateur');
    }
}

// Mario Kart 7 Management
async function loadMarioKartData() {
    try {
        const [# thoughts
This is a complex request to create a 3DS emulation server similar to Pretendo with friend list support and Mario Kart 7 online functionality. I need to create a server that can handle 3DS network protocols, user management, friend lists, and basic Mario Kart 7 multiplayer support. The implementation will need to reverse-engineer or simulate Nintendo's network protocols while providing a web interface for administration.

I'll structure this as a Node.js application with multiple services handling different aspects: authentication, friend management, game-specific protocols, and web administration. The server will need to handle various Nintendo network protocols and provide REST APIs for the web interface.

# useful_guidelines_from_blueprints


# directory_structure
```json
[
    {"path": "server.js", "status": "new"},
    {"path": "config/database.js", "status": "new"},
    {"path": "config/nintendo.js", "status": "new"},
    {"path": "services/auth.js", "status": "new"},
    {"path": "services/friends.js", "status": "new"},
    {"path": "services/mariokart7.js", "status": "new"},
    {"path": "services/nintendo-protocols.js", "status": "new"},
    {"path": "routes/api.js", "status": "new"},
    {"path": "routes/web.js", "status": "new"},
    {"path": "models/user.js", "status": "new"},
    {"path": "models/friendship.js", "status": "new"},
    {"path": "models/game-session.js", "status": "new"},
    {"path": "middleware/auth.js", "status": "new"},
    {"path": "middleware/nintendo-auth.js", "status": "new"},
    {"path": "utils/crypto.js", "status": "new"},
    {"path": "utils/logger.js", "status": "new"},
    {"path": "public/index.html", "status": "new"},
    {"path": "public/admin.html", "status": "new"},
    {"path": "public/css/style.css", "status": "new"},
    {"path": "public/js/admin.js", "status": "new"},
    {"path": "database/init.sql", "status": "new"}
]
