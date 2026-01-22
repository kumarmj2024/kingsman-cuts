// VIP Callback Management for Admin Dashboard

// Function to load and display VIP callback requests
function loadVIPCallbacks() {
  const vipCallbackList = document.getElementById('vipCallbackList');
  const vipCallbackEmpty = document.getElementById('vipCallbackEmpty');
  const vipCallbackCount = document.getElementById('vipCallbackCount');

  if (!vipCallbackList) return;

  // Get VIP callback requests from localStorage
  const requests = JSON.parse(localStorage.getItem('vipCallbackRequests') || '[]');

  // Update count
  if (vipCallbackCount) {
    vipCallbackCount.textContent = requests.length;
  }

  // Show/hide empty state
  if (requests.length === 0) {
    if (vipCallbackEmpty) vipCallbackEmpty.style.display = 'block';
    vipCallbackList.style.display = 'none';
    return;
  }

  if (vipCallbackEmpty) vipCallbackEmpty.style.display = 'none';
  vipCallbackList.style.display = 'grid';

  // Clear existing content
  vipCallbackList.innerHTML = '';

  // Sort by most recent first
  const sortedRequests = [...requests].reverse();

  // Render each callback request
  sortedRequests.forEach((request, index) => {
    const requestCard = document.createElement('div');
    requestCard.style.cssText = 'background: var(--color-bg-elevated); padding: 1.5rem; border-radius: 8px; border: 1px solid var(--color-border-subtle);';

    const requestDate = new Date(request.requestedAt);
    const formattedDate = requestDate.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });

    requestCard.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 1rem;">
        <div>
          <h4 style="margin: 0 0 0.25rem 0; color: var(--color-text-main); font-size: 1.1rem;">
            ${request.name}
          </h4>
          <p style="margin: 0; font-size: 0.85rem; color: var(--color-text-soft);">
            Requested on ${formattedDate}
          </p>
        </div>
        <span style="background: rgba(255, 215, 0, 0.2); color: #FFD700; padding: 0.25rem 0.75rem; border-radius: 12px; font-size: 0.75rem; font-weight: 600; margin-left: auto;">
          ${request.status.toUpperCase()}
        </span>
      </div>

      ${request.isHomeService ? `
        <div style="margin-bottom: 0.75rem; display: inline-block; background: rgba(56, 189, 248, 0.15); color: #38bdf8; padding: 0.25rem 0.75rem; border-radius: 6px; font-size: 0.85rem; font-weight: 600; border: 1px solid rgba(56, 189, 248, 0.3);">
          🏠 At-Home Service Request
        </div>
      ` : ''}
      
      <div style="display: grid; gap: 0.75rem; margin-bottom: 1rem;">
        <div style="display: flex; align-items: center; gap: 0.5rem;">
          <span style="font-size: 1.2rem;">📞</span>
          <div>
            <div style="font-size: 0.75rem; color: var(--color-text-soft); margin-bottom: 0.125rem;">Phone</div>
            <a href="tel:${request.phone}" style="color: var(--color-accent); text-decoration: none; font-weight: 600;">
              ${request.phone}
            </a>
          </div>
        </div>
        
        ${request.email ? `
          <div style="display: flex; align-items: center; gap: 0.5rem;">
            <span style="font-size: 1.2rem;">📧</span>
            <div>
              <div style="font-size: 0.75rem; color: var(--color-text-soft); margin-bottom: 0.125rem;">Email</div>
              <a href="mailto:${request.email}" style="color: var(--color-accent); text-decoration: none;">
                ${request.email}
              </a>
            </div>
          </div>
        ` : ''}
        
        <div style="display: flex; align-items: center; gap: 0.5rem;">
          <span style="font-size: 1.2rem;">⏰</span>
          <div>
            <div style="font-size: 0.75rem; color: var(--color-text-soft); margin-bottom: 0.125rem;">Preferred Time</div>
            <div style="color: var(--color-text-main); text-transform: capitalize;">
              ${request.preferredTime.replace('-', ' ')}
            </div>
          </div>
        </div>
        
        ${request.message ? `
          <div style="display: flex; align-items: start; gap: 0.5rem;">
            <span style="font-size: 1.2rem;">💬</span>
            <div>
              <div style="font-size: 0.75rem; color: var(--color-text-soft); margin-bottom: 0.125rem;">Message</div>
              <div style="color: var(--color-text-muted); font-style: italic; line-height: 1.5;">
                "${request.message}"
              </div>
            </div>
          </div>
        ` : ''}
      </div>
      
      <div style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
        <button 
          class="btn btn-primary" 
          onclick="window.location.href='tel:${request.phone}'"
          style="flex: 1; min-width: 120px;"
        >
          📞 Call Now
        </button>
        <button 
          class="btn btn-outline" 
          onclick="markVIPCallbackCompleted(${index})"
          style="flex: 1; min-width: 120px;"
        >
          ✓ Mark as Completed
        </button>
      </div>
    `;

    vipCallbackList.appendChild(requestCard);
  });
}

// Function to mark callback as completed
function markVIPCallbackCompleted(index) {
  const requests = JSON.parse(localStorage.getItem('vipCallbackRequests') || '[]');

  if (confirm('Mark this callback request as completed?')) {
    // Remove from array (reverse index since we display reversed)
    const actualIndex = requests.length - 1 - index;
    requests.splice(actualIndex, 1);

    // Save back to localStorage
    localStorage.setItem('vipCallbackRequests', JSON.stringify(requests));

    // Reload the list
    loadVIPCallbacks();

    alert('Callback request marked as completed!');
  }
}

// Export functions to global scope
window.loadVIPCallbacks = loadVIPCallbacks;
window.markVIPCallbackCompleted = markVIPCallbackCompleted;
