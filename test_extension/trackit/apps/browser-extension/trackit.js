// Wait for DOM to load
document.addEventListener('DOMContentLoaded', function() {
    const openDashboardBtn = document.getElementById('openDashboard');
    const openReceiverBtn = document.getElementById('openReceiver');
    const testConnectionBtn = document.getElementById('testConnection');
    const loading = document.getElementById('loading');
    const status = document.getElementById('status');

    // Function to show loading state
    function showLoading() {
        loading.style.display = 'block';
        status.textContent = 'Checking connection...';
    }

    // Function to hide loading state
    function hideLoading() {
        loading.style.display = 'none';
    }

    // Function to update status
    function updateStatus(message, isError = false) {
        status.textContent = message;
        status.style.color = isError ? '#ff6b6b' : '#4ecdc4';
    }

    // Function to check if React app is running
    async function checkReactApp() {
        try {
            const response = await fetch('http://localhost:5173');
            return response.ok;
        } catch (error) {
            return false;
        }
    }

    // Function to check if Express API is running
    async function checkExpressAPI() {
        try {
            const response = await fetch('http://localhost:8000/api/health');
            return response.ok;
        } catch (error) {
            return false;
        }
    }

    // Open Dashboard button
    openDashboardBtn.addEventListener('click', async function() {
        showLoading();
        
        const isReactRunning = await checkReactApp();
        hideLoading();
        
        if (isReactRunning) {
            chrome.tabs.create({
                url: "http://localhost:5173/dashboard",
                active: true
            });
            updateStatus('✅ Dashboard opened successfully!');
        } else {
            chrome.tabs.create({
                url: "http://localhost:5173/dashboard",
                active: true
            });
            updateStatus('⚠️ Dashboard opened, but React app may not be running', true);
        }
    });

    // Open Attendance Receiver button
    openReceiverBtn.addEventListener('click', async function() {
        showLoading();
        
        const isReactRunning = await checkReactApp();
        hideLoading();
        
        if (isReactRunning) {
            chrome.tabs.create({
                url: "http://localhost:5173/dashboard",
                active: true
            });
            updateStatus('✅ Dashboard opened successfully!');
        } else {
            chrome.tabs.create({
                url: "http://localhost:5173/dashboard",
                active: true
            });
            updateStatus('⚠️ Dashboard opened, but React app may not be running', true);
        }
    });

    // Test Connection button
    testConnectionBtn.addEventListener('click', async function() {
        showLoading();
        
        const [isReactRunning, isExpressRunning] = await Promise.all([
            checkReactApp(),
            checkExpressAPI()
        ]);
        
        hideLoading();
        
        if (isReactRunning && isExpressRunning) {
            updateStatus('✅ All services are running!');
            chrome.tabs.create({
                url: "http://localhost:5173/dashboard",
                active: true
            });
        } else if (isReactRunning && !isExpressRunning) {
            updateStatus('⚠️ React app running, but Express API is not running', true);
        } else if (!isReactRunning && isExpressRunning) {
            updateStatus('⚠️ Express API running, but React app is not running', true);
        } else {
            updateStatus('❌ Neither React app nor Express API is running', true);
            chrome.tabs.create({
                url: chrome.runtime.getURL("test_connection.html"),
                active: true
            });
        }
    });

    // Auto-check connection on popup open
    showLoading();
    checkReactApp().then(isRunning => {
        hideLoading();
        if (isRunning) {
            updateStatus('✅ Ready to use!');
        } else {
            updateStatus('⚠️ React app not running. Click "Test Connection" for details.', true);
        }
    });
});