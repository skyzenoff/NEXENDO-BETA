// Nintendo 3DS Server Admin Interface
class Nintendo3DSAdmin {
    constructor() {
        this.currentSection = 'users';
        this.refreshInterval = null;
        this.apiEndpoint = '/api';
        this.sessionToken = localStorage.getItem('adminSessionToken');
        
        this.init();
    }

    init() {
        this.setupNavigation();
        this.setupEventListeners();
        this.loadSection('users');
        this.startSystemMonitoring();
    }

    setupNavigation() {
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
                this.loadSection(sectionName);
            });
        });
    }

    setupEventListeners() {
        // Auto-refresh toggle
        document.addEventListener('keydown', (e) => {
            if (e.ctrlKey && e.key === 'r') {
                e.preventDefault();
                this.refreshCurrentSection();
            }
        });

        // Form submissions
        document.addEventListener('submit', (e) => {
            if (e.target.id === 'create-user-form') {
                e.preventDefault();
                this.createUser();
            }
        });

        // Search functionality
        document.addEventListener('input', (e) => {
            if (e.target.id === 'user-search') {
                this.debounce(() => this.searchUsers(e.target.value), 300)();
            }
        });
    }

    async makeRequest(endpoint, method = 'GET', body = null) {
        const options = {
            method,
            headers: {
                'Content-Type': 'application/json'
            }
        };

        if (body) {
            options.body = JSON.stringify(body);
        }

        try {
            const response = await fetch(`${this.apiEndpoint}${endpoint}`, options);
            return response;
        } catch (error) {
            console.error('API request failed:', error);
            throw error;
        }
    }

    loadSection(sectionName) {
        // Hide all sections
        document.querySelectorAll('.admin-section').forEach(section => {
            section.classList.add('d-none');
        });
        
        // Show target section
        const targetSection = document.getElementById(`${sectionName}-section`);
        if (targetSection) {
            targetSection.classList.remove('d-none');
            this.currentSection = sectionName;
            
            // Load section-specific data
            switch (sectionName) {
                case 'users':
                    this.loadUsers();
                    break;
                case 'mario-kart':
                    this.loadMarioKartData();
                    break;
                case 'friends':
                    this.loadFriendsData();
                    break;
                case 'logs':
                    this.loadLogs();
                    break;
                case 'settings':
                    this.loadSettings();
                    break;
            }
        }
    }

    refreshCurrentSection() {
        this.loadSection(this.currentSection);
    }

    // Users Management
    async loadUsers() {
        try {
            this.showLoading('users-table');
            
            const response = await this.makeRequest('/users');
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }
            
            const data = await response.json();
            this.renderUsersTable(data.users || []);
        } catch (error) {
            console.error('Error loading users:', error);
            this.showError('Impossible de charger la liste des consoles');
            this.renderUsersTable([]);
        }
    }

    renderUsersTable(users) {
        const tbody = document.getElementById('users-table');
        
        if (!users || users.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="6" class="text-center text-muted">
                        <i class="fas fa-gamepad me-2"></i>
                        Aucune console 3DS connectée
                    </td>
                </tr>
            `;
            return;
        }
        
        tbody.innerHTML = users.map(user => `
            <tr>
                <td>
                    <div class="d-flex align-items-center">
                        <div class="status-indicator ${this.getStatusClass(user.status)} me-3"></div>
                        <div>
                            <code class="text-primary">${this.escapeHtml(user.console_id?.substring(0, 12) || 'Inconnu')}...</code>
                            <div class="text-muted small">Console Nintendo 3DS</div>
                        </div>
                    </div>
                </td>
                <td>
                    <code>${user.principal_id || 'Non assigné'}</code>
                </td>
                <td>
                    <div>
                        <code>${this.formatFriendCode(user.friend_code) || 'N/A'}</code>
                        ${user.nna_id ? `<div class="text-muted small">NNA: ${user.nna_id}</div>` : ''}
                    </div>
                </td>
                <td>
                    <span class="badge bg-${this.getStatusBadgeClass(user.status)}">
                        ${this.getStatusText(user.status)}
                    </span>
                </td>
                <td>
                    <div>${this.formatDate(user.created_at)}</div>
                    <div class="text-muted small">
                        Dernière: ${this.formatDate(user.last_login) || 'Jamais'}
                    </div>
                </td>
                <td>
                    <div class="btn-group btn-group-sm">
                        <button class="btn btn-outline-primary" onclick="admin.viewUser(${user.id})" title="Voir les détails">
                            <i class="fas fa-eye"></i>
                        </button>
                        <button class="btn btn-outline-danger" onclick="admin.confirmBanUser(${user.id}, '${this.escapeHtml(user.console_id)}')" title="Bannir la console">
                            <i class="fas fa-ban"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `).join('');
    }

    getStatusClass(status) {
        switch (status) {
            case 'online': return 'online';
            case 'away': return 'away';
            default: return 'offline';
        }
    }

    getStatusBadgeClass(status) {
        switch (status) {
            case 'online': return 'success';
            case 'away': return 'warning';
            default: return 'secondary';
        }
    }

    getStatusText(status) {
        switch (status) {
            case 'online': return 'En ligne';
            case 'away': return 'Absent';
            default: return 'Hors ligne';
        }
    }

    formatFriendCode(friendCode) {
        if (!friendCode) return null;
        
        // Remove any existing formatting
        const cleaned = friendCode.toString().replace(/[^0-9]/g, '');
        
        // Format as XXXX-XXXX-XXXX
        if (cleaned.length === 12) {
            return `${cleaned.slice(0,4)}-${cleaned.slice(4,8)}-${cleaned.slice(8,12)}`;
        }
        
        return friendCode;
    }

    async searchUsers(query) {
        if (!query.trim()) {
            this.loadUsers();
            return;
        }

        try {
            const response = await this.makeRequest(`/users?search=${encodeURIComponent(query)}`);
            if (response.ok) {
                const data = await response.json();
                this.renderUsersTable(data.users || []);
            } else {
                this.showError('Erreur lors de la recherche');
            }
        } catch (error) {
            console.error('Search error:', error);
            this.showError('Erreur lors de la recherche');
        }
    }

    async createUser() {
        try {
            const consoleId = document.getElementById('new-console-id').value.trim();
            const friendCode = document.getElementById('new-friend-code').value.trim();
            const principalId = document.getElementById('new-principal-id').value.trim();
            
            if (!consoleId || !friendCode) {
                this.showError('Console ID et Friend Code sont obligatoires');
                return;
            }
            
            // Validate friend code format
            const cleanedFriendCode = friendCode.replace(/[^0-9]/g, '');
            if (cleanedFriendCode.length !== 12) {
                this.showError('Le Friend Code doit contenir exactement 12 chiffres');
                return;
            }
            
            const response = await this.makeRequest('/users', 'POST', {
                consoleId,
                friendCode: cleanedFriendCode,
                principalId: principalId ? parseInt(principalId) : null
            });
            
            if (response.ok) {
                const modal = bootstrap.Modal.getInstance(document.getElementById('createUserModal'));
                modal.hide();
                
                document.getElementById('create-user-form').reset();
                this.loadUsers();
                this.showSuccess('Console ajoutée avec succès');
            } else {
                const errorText = await response.text();
                this.showError(`Échec de la création: ${errorText}`);
            }
        } catch (error) {
            console.error('Error creating user:', error);
            this.showError('Impossible de créer la console');
        }
    }

    async viewUser(userId) {
        try {
            const response = await this.makeRequest(`/users/${userId}`);
            if (!response.ok) {
                throw new Error('Console non trouvée');
            }
            
            const user = await response.json();
            this.showUserDetailsModal(user);
        } catch (error) {
            console.error('Error viewing user:', error);
            this.showError('Impossible de charger les détails de la console');
        }
    }

    showUserDetailsModal(user) {
        const modalHTML = `
            <div class="modal fade" id="userDetailsModal" tabindex="-1">
                <div class="modal-dialog modal-lg">
                    <div class="modal-content">
                        <div class="modal-header">
                            <h5 class="modal-title">
                                <i class="fas fa-gamepad me-2"></i>
                                Détails de la console
                            </h5>
                            <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
                        </div>
                        <div class="modal-body">
                            <div class="row">
                                <div class="col-md-6">
                                    <h6><i class="fas fa-info-circle me-2"></i>Informations de base</h6>
                                    <table class="table table-sm">
                                        <tr><td><strong>Console ID:</strong></td><td><code>${user.console_id || 'N/A'}</code></td></tr>
                                        <tr><td><strong>Friend Code:</strong></td><td><code>${this.formatFriendCode(user.friend_code) || 'N/A'}</code></td></tr>
                                        <tr><td><strong>Principal ID:</strong></td><td>${user.principal_id || 'Non assigné'}</td></tr>
                                        <tr><td><strong>NNA ID:</strong></td><td>${user.nna_id || 'Non assigné'}</td></tr>
                                    </table>
                                </div>
                                <div class="col-md-6">
                                    <h6><i class="fas fa-chart-line me-2"></i>Activité</h6>
                                    <table class="table table-sm">
                                        <tr><td><strong>Première connexion:</strong></td><td>${this.formatDate(user.created_at)}</td></tr>
                                        <tr><td><strong>Dernière connexion:</strong></td><td>${this.formatDate(user.last_login) || 'Jamais'}</td></tr>
                                        <tr><td><strong>Statut actuel:</strong></td><td>
                                            <span class="badge bg-${this.getStatusBadgeClass(user.status)}">${this.getStatusText(user.status)}</span>
                                        </td></tr>
                                        <tr><td><strong>Amis:</strong></td><td>${user.friendCount || 0}</td></tr>
                                        <tr><td><strong>Jeu actuel:</strong></td><td>${user.current_game || 'Aucun'}</td></tr>
                                    </table>
                                </div>
                            </div>
                            
                            ${user.recentSessions && user.recentSessions.length > 0 ? `
                                <hr>
                                <h6><i class="fas fa-gamepad me-2"></i>Sessions de jeu récentes</h6>
                                <div class="table-responsive">
                                    <table class="table table-sm">
                                        <thead>
                                            <tr>
                                                <th>Jeu</th>
                                                <th>Date</th>
                                                <th>Durée</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            ${user.recentSessions.map(session => `
                                                <tr>
                                                    <td>${session.game_id}</td>
                                                    <td>${this.formatDate(session.created_at)}</td>
                                                    <td>${session.updated_at ? this.formatDuration(session.created_at, session.updated_at) : 'En cours'}</td>
                                                </tr>
                                            `).join('')}
                                        </tbody>
                                    </table>
                                </div>
                            ` : ''}
                        </div>
                        <div class="modal-footer">
                            <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Fermer</button>
                        </div>
                    </div>
                </div>
            </div>
        `;
        
        // Remove existing modal if any
        const existingModal = document.getElementById('userDetailsModal');
        if (existingModal) {
            existingModal.remove();
        }
        
        document.body.insertAdjacentHTML('beforeend', modalHTML);
        const modal = new bootstrap.Modal(document.getElementById('userDetailsModal'));
        modal.show();
    }

    confirmBanUser(userId, consoleId) {
        const confirmed = confirm(`Êtes-vous sûr de vouloir bannir la console ${consoleId.substring(0, 12)}... ?\n\nCette action empêchera la console de se reconnecter au serveur.`);
        
        if (confirmed) {
            this.banUser(userId);
        }
    }

    async banUser(userId) {
        try {
            const response = await this.makeRequest(`/users/${userId}/ban`, 'DELETE', {
                reason: 'Banni via l\'interface d\'administration'
            });
            
            if (response.ok) {
                this.loadUsers();
                this.showSuccess('Console bannie avec succès');
            } else {
                const error = await response.text();
                this.showError(`Échec du bannissement: ${error}`);
            }
        } catch (error) {
            console.error('Error banning user:', error);
            this.showError('Impossible de bannir la console');
        }
    }

    // Mario Kart 7 Management
    async loadMarioKartData() {
        try {
            const [lobbiesResponse, racesResponse] = await Promise.all([
                this.makeRequest('/mk7/lobbies'),
                this.makeRequest('/mk7/races')
            ]);
            
            const lobbies = lobbiesResponse.ok ? await lobbiesResponse.json() : [];
            const races = racesResponse.ok ? await racesResponse.json() : [];
            
            this.renderMK7Lobbies(lobbies);
            this.renderMK7Races(races);
            this.loadMK7Leaderboard();
        } catch (error) {
            console.error('Error loading Mario Kart data:', error);
            this.showError('Impossible de charger les données Mario Kart 7');
            this.renderMK7Lobbies([]);
            this.renderMK7Races([]);
        }
    }

    renderMK7Lobbies(lobbies) {
        const container = document.getElementById('open-lobbies-list');
        
        if (!lobbies || lobbies.length === 0) {
            container.innerHTML = `
                <div class="text-muted text-center p-4">
                    <i class="fas fa-car fa-2x mb-2"></i><br>
                    Aucun lobby Mario Kart 7 actif
                </div>
            `;
            return;
        }
        
        container.innerHTML = lobbies.map(lobby => `
            <div class="lobby-item">
                <h6><i class="fas fa-users me-2"></i>Lobby ${lobby.id}</h6>
                <div class="d-flex justify-content-between align-items-center">
                    <div>
                        <small class="text-muted">
                            <i class="fas fa-map me-1"></i>Circuit: ${lobby.trackName || 'Inconnu'}
                        </small><br>
                        <small class="text-muted">
                            <i class="fas fa-users me-1"></i>Joueurs: ${lobby.currentPlayers || 0}/${lobby.maxPlayers || 8}
                        </small>
                    </div>
                    <span class="badge bg-${lobby.status === 'waiting' ? 'success' : lobby.status === 'racing' ? 'warning' : 'secondary'}">
                        ${lobby.status === 'waiting' ? 'En attente' : lobby.status === 'racing' ? 'Course en cours' : lobby.status || 'Inconnu'}
                    </span>
                </div>
                ${lobby.players && lobby.players.length > 0 ? `
                    <div class="players-list mt-2">
                        ${lobby.players.map(player => `
                            <span class="badge bg-secondary player-badge">${this.formatFriendCode(player.friendCode) || 'Joueur'}</span>
                        `).join('')}
                    </div>
                ` : ''}
            </div>
        `).join('');
    }

    renderMK7Races(races) {
        const container = document.getElementById('active-races-list');
        
        if (!races || races.length === 0) {
            container.innerHTML = `
                <div class="text-muted text-center p-4">
                    <i class="fas fa-flag-checkered fa-2x mb-2"></i><br>
                    Aucune course récente
                </div>
            `;
            return;
        }
        
        container.innerHTML = races.slice(0, 5).map(race => `
            <div class="race-item">
                <h6><i class="fas fa-flag-checkered me-2"></i>Course ${race.lobby_id}</h6>
                <div class="d-flex justify-content-between">
                    <small class="text-muted">
                        <i class="fas fa-map me-1"></i>Circuit: ${race.track_id}
                    </small>
                    <small class="text-muted">
                        <i class="fas fa-clock me-1"></i>${this.formatDate(race.created_at)}
                    </small>
                </div>
                <div class="mt-2">
                    <small class="text-muted">
                        <i class="fas fa-users me-1"></i>Participants: ${race.race_data?.players?.length || 0}
                    </small>
                </div>
            </div>
        `).join('');
    }

    async loadMK7Leaderboard() {
        try {
            const response = await this.makeRequest('/mk7/leaderboard');
            const leaderboard = response.ok ? await response.json() : [];
            
            const tbody = document.getElementById('mk7-leaderboard');
            
            if (!leaderboard || leaderboard.length === 0) {
                tbody.innerHTML = `
                    <tr>
                        <td colspan="6" class="text-center text-muted">
                            <i class="fas fa-trophy me-2"></i>
                            Aucune donnée de course disponible
                        </td>
                    </tr>
                `;
                return;
            }
            
            tbody.innerHTML = leaderboard.slice(0, 10).map((player, index) => `
                <tr>
                    <td>
                        <strong class="text-nintendo">#${index + 1}</strong>
                        ${index === 0 ? '<i class="fas fa-crown text-warning ms-1"></i>' : ''}
                    </td>
                    <td><code>${this.formatFriendCode(player.friendCode) || 'Inconnu'}</code></td>
                    <td>${player.racesPlayed || 0}</td>
                    <td>${player.wins || 0}</td>
                    <td>
                        <span class="badge bg-${this.getWinRateBadge(player.winPercentage)}">
                            ${player.racesPlayed > 0 ? (((player.wins || 0) / player.racesPlayed) * 100).toFixed(1) : 0}%
                        </span>
                    </td>
                    <td><strong class="text-nintendo">${player.rating || 1000}</strong></td>
                </tr>
            `).join('');
        } catch (error) {
            console.error('Error loading leaderboard:', error);
        }
    }

    getWinRateBadge(percentage) {
        if (percentage >= 70) return 'success';
        if (percentage >= 50) return 'primary';
        if (percentage >= 30) return 'warning';
        return 'secondary';
    }

    // Friends Management
    async loadFriendsData() {
        try {
            const response = await this.makeRequest('/friends');
            const friendships = response.ok ? await response.json() : [];
            
            this.renderFriendRequests((friendships || []).filter(f => f.status === 'pending'));
            this.renderFriendStats(friendships || []);
        } catch (error) {
            console.error('Error loading friends data:', error);
            this.showError('Impossible de charger les données d\'amitié');
        }
    }

    renderFriendRequests(requests) {
        const container = document.getElementById('pending-friend-requests');
        
        if (!requests || requests.length === 0) {
            container.innerHTML = `
                <div class="text-muted text-center p-4">
                    <i class="fas fa-heart fa-2x mb-2"></i><br>
                    Aucune demande d'amitié en attente
                </div>
            `;
            return;
        }
        
        container.innerHTML = requests.map(request => `
            <div class="d-flex justify-content-between align-items-center p-3 border-bottom">
                <div>
                    <div>
                        <code class="text-primary">${this.formatFriendCode(request.user1_friend_code) || 'Inconnu'}</code>
                        <i class="fas fa-arrow-right mx-2 text-muted"></i>
                        <code class="text-success">${this.formatFriendCode(request.user2_friend_code) || 'Inconnu'}</code>
                    </div>
                    <small class="text-muted">
                        <i class="fas fa-clock me-1"></i>${this.formatDate(request.created_at)}
                    </small>
                </div>
                <span class="badge bg-warning">En attente</span>
            </div>
        `).join('');
    }

    renderFriendStats(friendships) {
        const totalFriendships = friendships.filter(f => f.status === 'accepted').length;
        const uniqueUsers = new Set([...friendships.map(f => f.user1_id), ...friendships.map(f => f.user2_id)]).size;
        const avgFriends = uniqueUsers > 0 ? (totalFriendships * 2 / uniqueUsers).toFixed(1) : 0;
        
        const totalElement = document.getElementById('total-friendships');
        const avgElement = document.getElementById('avg-friends-per-user');
        
        if (totalElement) totalElement.textContent = totalFriendships;
        if (avgElement) avgElement.textContent = avgFriends;
    }

    // Logs Management
    async loadLogs() {
        try {
            const level = document.getElementById('log-level-filter')?.value || '';
            const response = await this.makeRequest(`/logs?level=${level}&limit=100`);
            
            if (response.ok) {
                const logs = await response.json();
                this.renderLogs(logs);
            } else {
                this.renderLogs([]);
            }
        } catch (error) {
            console.error('Error loading logs:', error);
            this.showError('Impossible de charger les journaux');
            this.renderLogs([]);
        }
    }

    renderLogs(logs) {
        const container = document.getElementById('log-viewer');
        
        if (!logs || logs.length === 0) {
            container.innerHTML = `
                <div class="text-center text-muted p-4">
                    <i class="fas fa-file-alt fa-2x mb-2"></i><br>
                    Aucun journal disponible
                </div>
            `;
            return;
        }
        
        container.innerHTML = logs.map(log => `
            <div class="log-line">
                <span class="log-timestamp">${this.formatDate(log.timestamp)}</span>
                <span class="log-level ${log.level.toUpperCase()}">${log.level.toUpperCase()}</span>
                <span class="log-message">${this.escapeHtml(log.message)}</span>
            </div>
        `).join('');
    }

    // Settings Management
    async loadSettings() {
        try {
            // Load system stats
            const response = await this.makeRequest('/stats');
            if (response.ok) {
                const stats = await response.json();
                this.updateSystemStats(stats);
            }
        } catch (error) {
            console.error('Error loading settings:', error);
        }
    }

    updateSystemStats(stats) {
        // Update uptime
        const uptimeElement = document.getElementById('system-uptime');
        if (uptimeElement) {
            const uptime = process?.uptime ? this.formatUptime(process.uptime()) : this.formatUptime(stats.uptime || 0);
            uptimeElement.textContent = uptime;
        }

        // Update memory usage
        const memoryElement = document.getElementById('memory-usage');
        if (memoryElement) {
            const memoryMB = stats.memoryUsage ? Math.round(stats.memoryUsage.heapUsed / 1024 / 1024) : 0;
            memoryElement.textContent = `${memoryMB} MB`;
        }

        // Update connection stats
        const connectionsElement = document.getElementById('total-connections');
        if (connectionsElement) {
            connectionsElement.textContent = stats.totalUsers || 0;
        }

        const sessionsElement = document.getElementById('active-sessions');
        if (sessionsElement) {
            sessionsElement.textContent = stats.activeSessions || 0;
        }
    }

    formatUptime(seconds) {
        const days = Math.floor(seconds / 86400);
        const hours = Math.floor((seconds % 86400) / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        
        if (days > 0) return `${days}j ${hours}h`;
        if (hours > 0) return `${hours}h ${minutes}m`;
        return `${minutes}m`;
    }

    formatDuration(start, end) {
        const startTime = new Date(start);
        const endTime = new Date(end);
        const diffMs = endTime - startTime;
        const diffMins = Math.floor(diffMs / 60000);
        
        if (diffMins < 60) return `${diffMins}min`;
        
        const hours = Math.floor(diffMins / 60);
        const mins = diffMins % 60;
        return `${hours}h${mins > 0 ? ` ${mins}min` : ''}`;
    }

    // System monitoring
    startSystemMonitoring() {
        // Update system stats every 30 seconds when on settings page
        setInterval(() => {
            if (this.currentSection === 'settings' && document.visibilityState === 'visible') {
                this.loadSettings();
            }
        }, 30000);
    }

    // Utility functions
    showLoading(elementId) {
        const element = document.getElementById(elementId);
        if (element) {
            element.innerHTML = `
                <tr>
                    <td colspan="10" class="text-center p-4">
                        <div class="loading"></div>
                        <span class="ms-2">Chargement en cours...</span>
                    </td>
                </tr>
            `;
        }
    }

    showSuccess(message) {
        this.showAlert(message, 'success');
    }

    showError(message) {
        this.showAlert(message, 'danger');
    }

    showAlert(message, type) {
        const alertHTML = `
            <div class="alert alert-${type} alert-dismissible fade show" role="alert">
                <i class="fas fa-${type === 'success' ? 'check-circle' : 'exclamation-triangle'} me-2"></i>
                ${this.escapeHtml(message)}
                <button type="button" class="btn-close" data-bs-dismiss="alert"></button>
            </div>
        `;
        
        // Insert at top of main content
        const mainContent = document.querySelector('.col-lg-9');
        if (mainContent) {
            mainContent.insertAdjacentHTML('afterbegin', alertHTML);
            
            // Auto-dismiss after 5 seconds
            setTimeout(() => {
                const alert = mainContent.querySelector('.alert');
                if (alert) {
                    const bsAlert = new bootstrap.Alert(alert);
                    bsAlert.close();
                }
            }, 5000);
        }
    }

    formatDate(dateString) {
        if (!dateString) return 'Jamais';
        
        const date = new Date(dateString);
        if (isNaN(date.getTime())) return 'Date invalide';
        
        const now = new Date();
        const diff = now - date;
        
        if (diff < 60000) return 'À l\'instant';
        if (diff < 3600000) return `Il y a ${Math.floor(diff / 60000)}min`;
        if (diff < 86400000) return `Il y a ${Math.floor(diff / 3600000)}h`;
        if (diff < 604800000) return `Il y a ${Math.floor(diff / 86400000)}j`;
        
        return date.toLocaleDateString('fr-FR') + ' ' + date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    }

    escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    debounce(func, wait) {
        let timeout;
        return function executedFunction(...args) {
            const later = () => {
                clearTimeout(timeout);
                func(...args);
            };
            clearTimeout(timeout);
            timeout = setTimeout(later, wait);
        };
    }
}

// Dashboard functionality for index.html
class Nintendo3DSDashboard {
    constructor() {
        this.refreshInterval = 30000; // 30 seconds
        this.init();
    }

    init() {
        if (document.getElementById('users-online')) {
            this.loadDashboardData();
            this.startAutoRefresh();
        }
    }

    async loadDashboardData() {
        try {
            const response = await fetch('/api/stats');
            if (!response.ok) {
                throw new Error('Failed to fetch stats');
            }
            
            const data = await response.json();
            
            this.updateStats(data);
            this.updateRecentUsers(data.recentUsers || []);
            this.loadRecentLogs();
        } catch (error) {
            console.error('Error loading dashboard data:', error);
            // Set default values on error
            this.updateStats({
                onlineUsers: 0,
                activeSessions: 0,
                totalUsers: 0,
                gameStats: []
            });
        }
    }

    updateStats(data) {
        const updates = {
            'users-online': data.onlineUsers || 0,
            'active-races': data.activeSessions || 0,
            'total-users': data.totalUsers || 0,
            'mk7-players': data.gameStats?.find(g => g.game_id === 'mario_kart_7')?.active_sessions || 0,
            'friend-requests': data.pendingFriendRequests || 0
        };

        Object.entries(updates).forEach(([id, value]) => {
            const element = document.getElementById(id);
            if (element) {
                this.animateValue(element, parseInt(element.textContent) || 0, value);
            }
        });
    }

    updateRecentUsers(users) {
        const tbody = document.getElementById('recent-users');
        if (!tbody) return;
        
        if (users.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="5" class="text-center text-muted">
                        <i class="fas fa-gamepad me-2"></i>
                        Aucune console connectée récemment
                    </td>
                </tr>
            `;
            return;
        }
        
        tbody.innerHTML = users.slice(0, 10).map(user => `
            <tr>
                <td>
                    <div class="d-flex align-items-center">
                        <div class="status-indicator ${this.getStatusClass(user.status)} me-2"></div>
                        <code class="text-primary">${(user.console_id || 'Unknown').substring(0, 12)}...</code>
                    </div>
                </td>
                <td><code>${this.formatFriendCode(user.friend_code) || 'N/A'}</code></td>
                <td>
                    <span class="badge bg-${this.getStatusBadgeClass(user.status)}">
                        ${this.getStatusText(user.status)}
                    </span>
                </td>
                <td>${this.formatDate(user.last_login)}</td>
                <td>
                    ${user.current_game ? 
                        `<i class="fas fa-gamepad me-1"></i>${user.current_game}` : 
                        '<span class="text-muted">Aucun</span>'
                    }
                </td>
            </tr>
        `).join('');
    }

    getStatusClass(status) {
        switch (status) {
            case 'online': return 'online';
            case 'away': return 'away';
            default: return 'offline';
        }
    }

    getStatusBadgeClass(status) {
        switch (status) {
            case 'online': return 'success';
            case 'away': return 'warning';
            default: return 'secondary';
        }
    }

    getStatusText(status) {
        switch (status) {
            case 'online': return 'En ligne';
            case 'away': return 'Absent';
            default: return 'Hors ligne';
        }
    }

    formatFriendCode(friendCode) {
        if (!friendCode) return null;
        
        // Remove any existing formatting
        const cleaned = friendCode.toString().replace(/[^0-9]/g, '');
        
        // Format as XXXX-XXXX-XXXX
        if (cleaned.length === 12) {
            return `${cleaned.slice(0,4)}-${cleaned.slice(4,8)}-${cleaned.slice(8,12)}`;
        }
        
        return friendCode;
    }

    async loadRecentLogs() {
        try {
            const response = await fetch('/api/logs?limit=10');
            if (!response.ok) throw new Error('Failed to fetch logs');
            
            const logs = await response.json();
            
            const logEntries = document.getElementById('log-entries');
            if (!logEntries) return;
            
            if (logs.length === 0) {
                logEntries.innerHTML = `
                    <div class="log-entry info">
                        <i class="fas fa-info-circle"></i>
                        <div>
                            <div class="log-message">Serveur Nintendo 3DS opérationnel</div>
                            <div class="log-time">État du système</div>
                        </div>
                    </div>
                `;
                return;
            }
            
            logEntries.innerHTML = logs.map(log => `
                <div class="log-entry ${log.level}">
                    <i class="fas fa-${this.getLogIcon(log.level)}"></i>
                    <div>
                        <div class="log-message">${this.escapeHtml(log.message)}</div>
                        <div class="log-time">${this.formatDate(log.timestamp)}</div>
                    </div>
                </div>
            `).join('');
            
        } catch (error) {
            console.error('Error loading logs:', error);
        }
    }

    getLogIcon(level) {
        const icons = {
            info: 'info-circle',
            warn: 'exclamation-triangle',
            error: 'times-circle',
            debug: 'bug'
        };
        return icons[level] || 'info-circle';
    }

    animateValue(element, start, end) {
        const duration = 1000;
        const startTime = performance.now();
        
        const animate = (currentTime) => {
            const elapsed = currentTime - startTime;
            const progress = Math.min(elapsed / duration, 1);
            
            const value = Math.floor(start + (end - start) * progress);
            element.textContent = value;
            
            if (progress < 1) {
                requestAnimationFrame(animate);
            }
        };
        
        requestAnimationFrame(animate);
    }

    formatDate(dateString) {
        if (!dateString) return 'Jamais';
        
        const date = new Date(dateString);
        if (isNaN(date.getTime())) return 'Date invalide';
        
        const now = new Date();
        const diff = now - date;
        
        if (diff < 60000) return 'À l\'instant';
        if (diff < 3600000) return `Il y a ${Math.floor(diff / 60000)}min`;
        if (diff < 86400000) return `Il y a ${Math.floor(diff / 3600000)}h`;
        
        return date.toLocaleDateString('fr-FR') + ' ' + date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    }

    escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    startAutoRefresh() {
        setInterval(() => {
            if (document.visibilityState === 'visible') {
                this.loadDashboardData();
            }
        }, this.refreshInterval);
    }
}

// Initialize admin interface when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    if (document.querySelector('.admin-nav-link')) {
        window.admin = new Nintendo3DSAdmin();
        
        // Auto-refresh every 30 seconds
        setInterval(() => {
            if (document.visibilityState === 'visible' && window.admin) {
                window.admin.refreshCurrentSection();
            }
        }, 30000);
    }
    
    // Initialize dashboard if on main page
    if (document.getElementById('users-online')) {
        window.dashboard = new Nintendo3DSDashboard();
    }
});
