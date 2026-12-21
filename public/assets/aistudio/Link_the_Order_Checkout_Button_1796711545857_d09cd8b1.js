async function placeOrder(customerId, cartItems, totalAmount) {
  const response = await fetch('https://shopifying-commerce-backend.kcross-net.workers.dev/api/orders', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${localStorage.getItem('userToken')}`
    },
    body: JSON.stringify({
      user_id: customerId,
      items: cartItems,
      total: totalAmount,
      status: 'new'
    })
  });

  const data = await response.json();
  if (response.ok) {
    alert('Order placed successfully! Order ID: ' + data.orderId);
  }
}